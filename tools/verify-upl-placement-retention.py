"""Verify the local UPL placement retention bundle without a game install."""

import argparse
import hashlib
import json
import xml.etree.ElementTree as ET
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--bundle", type=Path, default=Path(
    "C:/Projects/ModKit/.temp/Owners/crossover-allraces/retained/upl-placement"
), help="Retained UPL placement directory")
bundle = parser.parse_args().bundle.resolve()
manifest = json.loads((bundle / "manifest.json").read_text())
for item in manifest["files"]:
    relative = Path(item["retained"])
    if relative.parts[:2] != (".temp", "upl-placement"):
        raise ValueError(f"Unexpected retained path: {relative}")
    retained = (bundle / Path(*relative.parts[2:])).resolve()
    if not retained.is_relative_to(bundle):
        raise ValueError(f"Retained path escapes the bundle: {relative}")
    data = retained.read_bytes()
    assert len(data) == item["bytes"], item["retained"]
    assert hashlib.sha256(data).hexdigest() == item["sha256"], item["retained"]
assert sum(item["bytes"] for item in manifest["files"]) == manifest["bytes"]

data_dir = Path("mods/UPL-Data.SC2Mod/Base.SC2Data")
catalog_path = data_dir / "GameLotcData/UPL_Placement.xml"
snapshot = bundle / "working-source" / data_dir
catalog = ET.parse(repo / catalog_path).getroot()
assert ET.tostring(catalog) == ET.tostring(ET.parse(snapshot / "GameLotcData/UPL_Placement.xml").getroot())
include = ET.parse(snapshot / "GameData.xml").getroot()
assert any(node.get("path") == "GameLotcData/UPL_Placement.xml" for node in include)
actors = {node.get("id"): node for node in catalog.findall("CActorModel")}
models = {node.get("id"): node for node in catalog.findall("CModel")}
units = catalog.findall("CActorUnit")
assert len(units) == 13
battle = ET.parse(snapshot / "GameData/ActorData.xml").getroot()
for identifier in ("LotCUPLBattleStation", "UPLBattleStationHitBoxTest"):
    node = battle.find(f"./CActorUnit[@id='{identifier}']")
    assert node.get("parent") == "TerranBuildingEx"
    units.append(node)
for unit in units:
    model = models[unit.find("PlacementModel").get("value")]
    assert model.find("Model").get("value").lower().endswith(".m3")
    for field, expected in (("PlacementActorModel", "UPLSharedPlacement"), ("PlaceholderActorModel", "UPLSharedPlaceholder")):
        assert actors[unit.find(field).get("value")].get("parent") == expected
for texture in catalog.findall("CTexture"):
    assert (bundle / "assets" / texture.find("File").get("value")).is_file()
for effect in ("UPLPlacementGlaze", "UPLPlacementDistortion"):
    assert (bundle / "assets" / models[effect].find("Model").get("value")).is_file()
print(f"Verified {len(manifest['files'])} retained files, {manifest['bytes']} bytes and actor links for 14 structures.")
