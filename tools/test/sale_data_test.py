"""實價登錄買賣整理的測試：用虛構的買賣 CSV（欄位同官方格式）跑 tools/fetch_sale.py，
檢查門牌解析、篩選、社區分組、名冊對名稱、輸出格式。不連網。  python3 tools/test/sale_data_test.py"""
import csv, io, json, sys, tempfile, zipfile
from datetime import date
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import fetch_sale as S  # noqa: E402

HEAD = ["鄉鎮市區", "交易標的", "土地位置建物門牌", "土地移轉總面積平方公尺", "都市土地使用分區", "非都市土地使用分區", "非都市土地使用編定",
        "交易年月日", "交易筆棟數", "移轉層次", "總樓層數", "建物型態", "主要用途", "主要建材", "建築完成年月", "建物移轉總面積平方公尺",
        "建物現況格局-房", "建物現況格局-廳", "建物現況格局-衛", "建物現況格局-隔間", "有無管理組織", "總價元", "單價元平方公尺",
        "車位類別", "車位移轉總面積平方公尺", "車位總價元", "備註", "編號", "主建物面積", "附屬建物面積", "陽台面積", "電梯", "移轉編號"]
EN = ["The villages and towns urban district"] + ["x"] * (len(HEAD) - 1)
fail = 0


def ok(name, cond, info=""):
    global fail
    if not cond:
        fail += 1
        print("✗", name, info)


def row(dist, addr, ym, price, area=110.0, floor="十二層", floors="十六層", typ="住宅大樓(11層含以上有電梯)", use="住家用", built="1040620",
        rooms=3, car=0, car_area=0.0, target="房地(土地+建物)", note="", sid=None, pens="土地1建物1車位0"):
    row.i = getattr(row, "i", 0) + 1
    v = dict.fromkeys(HEAD, "")
    v.update({"鄉鎮市區": dist, "交易標的": target, "土地位置建物門牌": addr, "交易年月日": ym, "交易筆棟數": pens, "移轉層次": floor,
              "總樓層數": floors, "建物型態": typ, "主要用途": use, "建築完成年月": built, "建物移轉總面積平方公尺": str(area),
              "建物現況格局-房": str(rooms), "總價元": str(price), "車位總價元": str(car), "車位移轉總面積平方公尺": str(car_area),
              "備註": note, "編號": sid or f"RP{row.i}"})
    return [v[h] for h in HEAD]


def make_zip(path, by_code):
    with zipfile.ZipFile(path, "w") as z:
        for code, rows in by_code.items():
            buf = io.StringIO(); w = csv.writer(buf)
            w.writerow(HEAD); w.writerow(EN)
            for r in rows:
                w.writerow(r)
            z.writestr(f"{code}_lvr_land_a.csv", "﻿" + buf.getvalue())
            z.writestr(f"{code}_lvr_land_c.csv", "ignored")


# ---------- 門牌與數字
ok("門牌：全形、段、樓層", S.parse_addr("臺中市北屯區範例二街６０號十二樓之３") == ("北屯區", "範例二街", 60), S.parse_addr("臺中市北屯區範例二街６０號十二樓之３"))
ok("門牌：數字段改國字、巷弄", S.parse_addr("範例路2段566巷2-7號", "大甲區") == ("大甲區", "範例路二段566巷", 2), S.parse_addr("範例路2段566巷2-7號", "大甲區"))
ok("門牌：大道", S.parse_addr("臺中市西屯區範例大道四段７６１號") == ("西屯區", "範例大道四段", 761), S.parse_addr("臺中市西屯區範例大道四段７６１號"))
ok("門牌：村里鄰", S.parse_addr("新市區範例里10鄰範例街90巷35弄2號等") == ("新市區", "範例街90巷35弄", 2), S.parse_addr("新市區範例里10鄰範例街90巷35弄2號等"))
ok("門牌：地號不算", S.parse_addr("範例段456地號") is None)
ok("門牌號與樓之幾", [S.door(x) for x in ("臺中市北屯區範例二街６０之２號十二樓之３", "範例二街60號五樓", "範例路五段41巷9號八樓之3", "範例段456地號")] == [("60之2", 3), ("60", 0), ("9", 3), ("", 0)], [S.door(x) for x in ("臺中市北屯區範例二街６０之２號十二樓之３", "範例二街60號五樓", "範例路五段41巷9號八樓之3", "範例段456地號")])
ok("樓層", [S.floor_num(x) for x in ("十二層", "十五層", "三十二層", "全", "", "地下一層", "12樓")] == [12, 15, 32, 0, 0, 0, 12])
ok("社區名稱整理", [S.clean_name(x) for x in ("%範例社區管理委員會%", "範例花園管委會", "範例別墅*", "示範社區")] == ["範例社區", "範例花園", "範例別墅", "示範社區"])
ok("完工日", S.built_day("1040620") == 20150620 and S.built_day("0680207") == 19790207 and S.built_day("") == 0)

with tempfile.TemporaryDirectory() as td:
    td = Path(td)
    today = date(2026, 11, 25)   # 3 年 → 2023-11 起
    A = "臺中市北屯區範例二街{}號{}"
    b_rows = [
        row("北屯區", A.format("６０", "十二樓"), "1150801", 14_200_000, area=150.0, car=1_600_000, car_area=36.0, target="房地(土地+建物)+車位", pens="土地1建物1車位1"),
        row("北屯區", "臺中市北屯區範例二街６２號五樓之２", "1150301", 9_800_000, area=90.0),
        row("北屯區", A.format("６６", "九樓"), "1141101", 12_600_000, area=142.0, car=0, car_area=36.0, target="房地(土地+建物)+車位", pens="土地1建物1車位1"),
        row("北屯區", A.format("６０", "一樓"), "1131201", 9_000_000, area=120.0, floor="一層"),
        row("北屯區", A.format("６０", "七樓"), "1150901", 8_000_000, note="親友、員工、共有人或其他特殊關係間之交易"),   # 排除
        row("北屯區", A.format("６０", "七樓"), "1121001", 8_000_000),                                             # 太舊
        row("北屯區", "臺中市北屯區範例二街８０號三樓", "1150601", 9_000_000, built="1100520", floors="十四層"),         # 另一個社區
        row("北屯區", "臺中市北屯區範例路５２巷４號３樓", "1150601", 5_000_000, typ="公寓(5樓含以下無電梯)", built="0750101", floors="五層"),
        row("北屯區", "臺中市北屯區範例街３１號", "1150601", 12_000_000, typ="透天厝", floor="全", floors="三層"),       # 透天不收
        row("北屯區", "範例段456地號", "1150601", 850_000, target="土地"),                                           # 土地
        row("北屯區", A.format("６８", "三樓"), "1150601", 7_000_000, use="商業用", rooms=0),                      # 非住宅
        row("北屯區", A.format("６８", "六樓"), "1150701", 11_000_000, note="陽台外推；其他增建；"),               # 增建：照算有標記
    ]
    b_rows.append(b_rows[1][:])   # 重複編號
    d_rows = [
        row("北區", "臺南市北區範例路五段４１巷９號八樓之３", "1150901", 8_800_000, built="0920916", floors="十四層"),
        row("北區", "臺南市北區範例路五段４１巷１１號三樓", "1150301", 8_000_000, built="0920916", floors="十四層"),
        row("東區", "臺南市東區範例東路３４６號五樓", "1150301", 6_000_000, built="0940101", floors="十二層"),
    ]
    z1 = td / "a.zip"
    make_zip(z1, {"b": b_rows, "d": d_rows, "x": [row("某區", "某路1號", "1150101", 1_000_000)]})
    clusters, frm, total = S.build([z1.read_bytes(), z1.read_bytes()], today)
    ok("期間起點", frm == "2023-11", frm)
    ok("只收三市", set(clusters) == {"b", "d"}, set(clusters))
    bc = {(c["dist"], c["street"], c["built"], c["floors"]): c for c in clusters["b"]}
    home = bc.get(("北屯區", "範例二街", 20150620, 16))
    ok("同社區分在一起（含一樓、增建；排除親友、太舊、商業、重複）", home and len(home["rows"]) == 5, home and [r["id"] for r in home["rows"]])
    ok("社區門牌範圍", home and (home["nmin"], home["nmax"]) == (60, 68), home and (home["nmin"], home["nmax"]))
    ok("另一個社區（完工日、樓層不同）", ("北屯區", "範例二街", 20210520, 14) in bc)
    ok("公寓也收", ("北屯區", "範例路52巷", 19860101, 5) in bc, list(bc))
    ok("透天、土地不收", len(clusters["b"]) == 3, list(bc))
    r0 = next(r for r in home["rows"] if r["no"] == 60 and r["floor"] == 12)
    ok("金額千元、總坪數、車位坪數、車位數", r0["price"] == 14200 and r0["car"] == 1600 and r0["carN"] == 1 and abs(r0["ping"] - 45.38) < .01 and abs(r0["carPing"] - 10.89) < .01, r0)
    r3 = next(r for r in home["rows"] if r["no"] == 62)
    ok("門牌字串與樓之幾", r0["noS"] == "60" and r0["unit"] == 0 and r3["noS"] == "62" and r3["unit"] == 2, (r0["noS"], r3["noS"], r3["unit"]))
    ok("增建標記", any(r["flags"] & S.F_ADD for r in home["rows"]))

    # 臺南名冊對名稱
    reg = [{"dist": "北區", "street": "範例路五段41巷", "no": 9, "year": 2003, "floors": 14, "name": "範例新城"},
           {"dist": "東區", "street": "範例東路", "no": 500, "year": 2005, "floors": 12, "name": "太遠的社區"},
           {"dist": "北區", "street": "範例路五段41巷", "no": 11, "year": 2015, "floors": 14, "name": "年份不對"}]
    hit = S.match_names(clusters["d"], reg)
    dn = {c["street"]: c["name"] for c in clusters["d"]}
    ok("名冊對名稱", hit == 1 and dn.get("範例路五段41巷") == "範例新城" and dn.get("範例東路") == "", dn)
    names = {"d": S.names_for("d", clusters["d"], reg),
             "b": S.names_for("b", [], [{"dist": "北屯區", "year": 2015, "hh": 120, "name": "測試社區"}])}
    ok("臺南名稱清單：對到的有 key、沒對到的沒有", any(n[0] == "範例新城" and n[2] for n in names["d"]) and any(n[0] == "太遠的社區" and not n[2] for n in names["d"]), names["d"])

    out = td / "out"
    S.write(out, clusters, frm, "2026-09", names, today)
    idx = json.loads((out / "index.json").read_text(encoding="utf-8"))
    ok("index：資料版本", idx["v"] == 2)
    ok("index：欄位、縣市", idx["rowCols"] == S.ROW_COLS and idx["clusterCols"] == S.CLUSTER_COLS and set(idx["counties"]) == {"b", "d"}, idx)
    ok("index：名稱模式", idx["counties"]["b"]["nameMode"] == "pick" and idx["counties"]["d"]["nameMode"] == "match")
    f = json.loads((out / "b" / "北屯區.json").read_text(encoding="utf-8"))
    C = {k: i for i, k in enumerate(S.ROW_COLS)}
    ok("行政區檔：社區與成交", len(f["clusters"]) == 3 and len(f["rows"]) == 7, (len(f["clusters"]), len(f["rows"])))
    ok("成交由新到舊", all(f["rows"][i][C["ym"]] >= f["rows"][i + 1][C["ym"]] for i in range(len(f["rows"]) - 1)))
    ci = next(i for i, c in enumerate(f["clusters"]) if c[0] == "範例二街" and c[1] == 20150620)
    ok("成交指到正確社區", sum(1 for r in f["rows"] if r[C["c"]] == ci) == 5)
    nb = json.loads((out / "b" / "names.json").read_text(encoding="utf-8"))
    ok("臺中名冊", nb["names"] == [["測試社區", "北屯區", "", 2015, 120]], nb)
    ok("再寫一次會清掉舊檔", (S.write(out, clusters, frm, "2026-09", {}, today) or True) and not (out / "b" / "names.json").exists())

print("買賣資料測試：" + ("全部通過" if not fail else f"{fail} 項失敗"))
sys.exit(1 if fail else 0)
