#!/usr/bin/env python3
"""
向「来料检验数据看板」插入默认示例数据（6 条，覆盖 Pass / Fail / MRB 已结案与进行中 / 可选字段留空等场景）。

用法示例：
  # 插入到线上 Nginx 地址
  python3 scripts/seed_inspections.py --base-url http://10.17.150.235:8095/bytedance-iqc

  # 插入到本地开发服务
  python3 scripts/seed_inspections.py --base-url http://127.0.0.1:8080

  # 自定义账号密码或强制重复插入
  python3 scripts/seed_inspections.py --base-url http://10.17.150.235:8095/bytedance-iqc --username admin --password admin123 --force
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from typing import Any

SAMPLE_RECORDS: list[dict[str, Any]] = [
    {
        "oxm": "畅快算",
        "inspection_location": "深圳",
        "inspection_date": "2026-12-09",
        "material_category": "DRAM",
        "material_supplier": "Samsung",
        "mpn": "M321R4GA3EB3-CCPEC",
        "lot_no": "LOT-20261209-01",
        "date_code": "2611",
        "incoming_qty": 500,
        "sample_qty": 32,
        "arrival_date": "2026-12-08",
        "inspection_result": "Pass",
        "defect_type": "",
        "escalate_mrb": "N",
        "mrb_start_time": "",
        "mrb_end_time": "",
    },
    {
        "oxm": "畅快算",
        "inspection_location": "苏州",
        "inspection_date": "2026-12-09",
        "material_category": "CPU",
        "material_supplier": "Intel",
        "mpn": "PK8071305120500",
        "lot_no": "LOT-20261209-02",
        "date_code": "2610",
        "incoming_qty": 120,
        "sample_qty": 13,
        "arrival_date": "2026-12-08",
        "inspection_result": "Pass",
        "defect_type": "",
        "escalate_mrb": "N",
        "mrb_start_time": "",
        "mrb_end_time": "",
    },
    {
        "oxm": "畅快算",
        "inspection_location": "深圳",
        "inspection_date": "2026-12-10",
        "material_category": "SSD",
        "material_supplier": "Kioxia",
        "mpn": "KCMYXVUG3T84",
        "lot_no": "",
        "date_code": "2612",
        "incoming_qty": 200,
        "sample_qty": 20,
        "arrival_date": "2026-12-09",
        "inspection_result": "Fail",
        "defect_type": "外观不良",
        "escalate_mrb": "Y",
        "mrb_start_time": "2026-12-10-10:15",
        "mrb_end_time": "2026-12-10-16:40",
    },
    {
        "oxm": "畅快算",
        "inspection_location": "东莞",
        "inspection_date": "2026-12-11",
        "material_category": "L6-Power shelf",
        "material_supplier": "Delta",
        "mpn": "DPS-3000AB-12",
        "lot_no": "LOT-20261211-01",
        "date_code": "2609",
        "incoming_qty": 60,
        "sample_qty": 8,
        "arrival_date": "2026-12-10",
        "inspection_result": "Fail",
        "defect_type": "功能不良",
        "escalate_mrb": "Y",
        "mrb_start_time": "2026-12-11-09:30",
        "mrb_end_time": "",
    },
    {
        "oxm": "畅快算",
        "inspection_location": "深圳",
        "inspection_date": "2026-12-11",
        "material_category": "L6-连接器",
        "material_supplier": "Amphenol",
        "mpn": "10145678-001LF",
        "lot_no": "LOT-20261211-02",
        "date_code": "",
        "incoming_qty": 1000,
        "sample_qty": 50,
        "arrival_date": "2026-12-10",
        "inspection_result": "Fail",
        "defect_type": "标签或条码不良",
        "escalate_mrb": "N",
        "mrb_start_time": "",
        "mrb_end_time": "",
    },
    {
        "oxm": "畅快算",
        "inspection_location": "苏州",
        "inspection_date": "2026-12-11",
        "material_category": "NIC",
        "material_supplier": "NVIDIA",
        "mpn": "MCX75310AAS-NEAT",
        "lot_no": "LOT-20261211-03",
        "date_code": "2611",
        "incoming_qty": 160,
        "sample_qty": 20,
        "arrival_date": "2026-12-10",
        "inspection_result": "Pass",
        "defect_type": "",
        "escalate_mrb": "N",
        "mrb_start_time": "",
        "mrb_end_time": "",
    },
]


def api_request(
    base_url: str,
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    token: str | None = None,
) -> Any:
    url = f"{base_url.rstrip('/')}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json; charset=utf-8"}
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} {method} {url}: {body}") from e
    except urllib.error.URLError as e:
        raise RuntimeError(f"无法连接 {url}: {e.reason}") from e


def record_key(rec: dict[str, Any]) -> tuple[str, str, str, str]:
    return (
        str(rec.get("inspection_date", "")),
        str(rec.get("material_category", "")),
        str(rec.get("mpn", "")),
        str(rec.get("lot_no", "")),
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="向来料检验数据看板写入默认示例记录")
    parser.add_argument(
        "--base-url",
        default="http://10.17.150.235:8095/bytedance-iqc",
        help="服务基础地址（默认：http://10.17.150.235:8095/bytedance-iqc）",
    )
    parser.add_argument("--username", default="admin", help="登录账号（默认：admin）")
    parser.add_argument("--password", default="admin123", help="登录密码（默认：admin123）")
    parser.add_argument("--force", action="store_true", help="跳过重复检查，强制插入全部示例记录")
    args = parser.parse_args()

    print(f"▶ 登录 {args.base_url} (账号: {args.username})...")
    login_resp = api_request(
        args.base_url,
        "POST",
        "/api/auth/login",
        {"username": args.username, "password": args.password},
    )
    token = login_resp.get("token")
    if not token:
        print("✗ 登录失败：未返回 token", file=sys.stderr)
        return 1

    existing_keys: set[tuple[str, str, str, str]] = set()
    if not args.force:
        list_resp = api_request(args.base_url, "GET", "/api/inspections?page=1&page_size=200", token=token)
        for item in list_resp.get("items", []):
            existing_keys.add(record_key(item))

    created = 0
    skipped = 0
    for rec in SAMPLE_RECORDS:
        k = record_key(rec)
        if not args.force and k in existing_keys:
            skipped += 1
            print(f"  - 跳过已存在：{rec['inspection_date']} | {rec['material_category']} | {rec['mpn']}")
            continue

        res = api_request(args.base_url, "POST", "/api/inspections", rec, token=token)
        created += 1
        print(
            f"  ✓ 已插入 #{res.get('id')}: {rec['inspection_date']} | {rec['inspection_location']} | "
            f"{rec['material_category']} | {rec['mpn']} | {rec['inspection_result']}"
            + (f" ({rec['defect_type']}, MRB={rec['escalate_mrb']})" if rec["inspection_result"] == "Fail" else "")
        )

    print(f"\n完成：新增 {created} 条，跳过 {skipped} 条。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
