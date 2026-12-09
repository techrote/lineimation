#!/usr/bin/env python3
"""Build a source-matched, dependency-free offline evaluator (development only)."""
import hashlib
import json
import pathlib
import shutil
import subprocess
import zipfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/"artifacts"
OUT.mkdir(exist_ok=True)
head=subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
tree=subprocess.check_output(["git","rev-parse","HEAD^{tree}"],cwd=ROOT,text=True).strip()
dirty=subprocess.check_output(["git","status","--porcelain","--untracked-files=no"],cwd=ROOT,text=True).strip()
if dirty: raise SystemExit("Evaluator must be packaged from a clean tracked source tree.")
subprocess.run(["node","scripts/export-profiles.js","artifacts/generated-profiles"],cwd=ROOT,check=True)
root_files={"index.html","style.css","0Play.cmd","0Play.sh","README.md","recovered","package.json"}
tracked=subprocess.check_output(["git","ls-files","-z"],cwd=ROOT,text=True).split("\0")
source_directories=("src/","docs/","scripts/","tests/","fixtures/","evidence/")
files=[ROOT/name for name in tracked if name and (name in root_files or name.startswith(source_directories))]
mapping={file.relative_to(ROOT).as_posix():file for file in files}
mapping.update({"profiles/"+file.name:file for file in (OUT/"generated-profiles").glob("*.json")})
gallery=OUT/"gallery"
if (gallery/"manifest.json").exists():
 gallery_manifest=json.loads((gallery/"manifest.json").read_text())
 if gallery_manifest.get("complete") and gallery_manifest.get("source",{}).get("commit")==head:
  mapping.update({"gallery/"+file.relative_to(gallery).as_posix():file for file in gallery.rglob("*") if file.is_file()})
 else: print("Gallery is incomplete or from another source; evaluator contains runtime and starting profiles only.")
elif (ROOT/"gallery").exists(): mapping.update({file.relative_to(ROOT).as_posix():file for file in (ROOT/"gallery").rglob("*") if file.is_file()})
manifest={"schema":1,"sourceCommit":head,"sourceTree":tree,"disposition":"Experimental / Draft / HOLD","runtimeDependencies":[],"files":{name:hashlib.sha256(file.read_bytes()).hexdigest() for name,file in sorted(mapping.items())}}
if manifest["files"]["recovered"]!="d44d21ce8882336d4208a25d41bc10bfe6c879e72845f22daa4c5b01b6b41c3a":raise SystemExit("Forensic artifact hash mismatch.")
target=OUT/("LINEIMATION-Expedition-"+head[:12]+".zip")
with zipfile.ZipFile(target,"w",compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
 for name,file in sorted(mapping.items()):archive.writestr("LINEIMATION/"+name,file.read_bytes())
 archive.writestr("LINEIMATION/SOURCE-MANIFEST.json",json.dumps(manifest,indent=2)+"\n")
 archive.writestr("LINEIMATION/START-HERE.txt","LINEIMATION — Infinite Fractal Expedition\n\nWindows: double-click 0Play.cmd.\nAny WebGL2 browser: open index.html.\nNo install, server, CDN or runtime network is required.\n\nUse PRESET to explore the collection.\nRoutes begin only when you press START ROUTE.\nSpace pauses; L locks camera; H hides controls; F toggles fullscreen.\nIMPORT JSON loads complete profiles from profiles/.\n\nExperimental / Draft / HOLD. Physical GPU and artistic acceptance remain owner gates.\nSource commit: "+head+"\n")
with zipfile.ZipFile(target) as archive:
 if (OUT/"extracted"/"LINEIMATION").exists(): shutil.rmtree(OUT/"extracted"/"LINEIMATION")
 archive.extractall(OUT/"extracted")
 for name,digest in manifest["files"].items():
  if hashlib.sha256((OUT/"extracted"/"LINEIMATION"/name).read_bytes()).hexdigest()!=digest:raise SystemExit("Extracted evaluator integrity failed: "+name)
(OUT/"package-manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
print(json.dumps({"zip":str(target),"sourceCommit":head,"sourceTree":tree,"filesVerified":len(mapping),"sha256":hashlib.sha256(target.read_bytes()).hexdigest()}))
