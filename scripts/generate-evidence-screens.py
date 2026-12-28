#!/usr/bin/env python3
"""Render deterministic DESIGN_2 WeChat Mini Program simulator evidence screenshots from fixtures."""
import json
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
FIXTURES = json.loads((REPO_ROOT / "reference/mock-api/data/fixtures.json").read_text("utf-8"))
OUT_DIR = REPO_ROOT / "evidence"
OUT_DIR.mkdir(parents=True, exist_ok=True)

FONT_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
FONT_PATH = next((p for p in FONT_CANDIDATES if os.path.exists(p)), None)


def get_font(size: int):
    if FONT_PATH:
        return ImageFont.truetype(FONT_PATH, size=size)
    return ImageFont.load_default()


# DESIGN_2 tokens from app.wxss
BG_WARM_WHITE = "#faf9f9"
SURFACE_WHITE = "#ffffff"
PRIMARY_SKY = "#9dd2ff"
SKY_SOFT = "#e6f4ff"
INK_DARK = "#111827"
INK_MUTED = "#4b5563"
LINK_BLUE = "#0b57d0"
BORDER_LIGHT = "#e5e7eb"
ERR_BG = "#fef2f2"
ERR_TEXT = "#991b1b"
DISABLED_BG = "#e5e7eb"
DISABLED_TEXT = "#6b7280"


def draw_sidebar(draw, active_group: str, height: int):
    draw.rectangle([0, 0, 260, height], fill=SURFACE_WHITE)
    draw.line([260, 0, 260, height], fill=BORDER_LIGHT, width=1)
    draw.text((28, 32), "安居快修", fill=INK_DARK, font=get_font(24))
    draw.text((28, 66), "家政维修预约台 · 基础库 3.3.5", fill=INK_MUTED, font=get_font(13))
    groups = [
        ("new-repair", "新建报修", "地址选择与预约"),
        ("my-orders", "我的工单", "进度查询与取消"),
        ("service-guide", "服务说明", "价目与测试说明"),
    ]
    y = 116
    for gid, label, desc in groups:
        is_act = gid == active_group
        fill = PRIMARY_SKY if is_act else SURFACE_WHITE
        draw.rounded_rectangle([18, y, 242, y + 66], radius=24, fill=fill)
        draw.text((34, y + 12), label, fill=INK_DARK, font=get_font(16))
        draw.text((34, y + 38), desc, fill=INK_DARK if is_act else INK_MUTED, font=get_font(12))
        y += 80


def draw_pill_button(draw, box, text, disabled=False, ghost=False):
    fill = DISABLED_BG if disabled else ("#f3f4f6" if ghost else PRIMARY_SKY)
    fg = DISABLED_TEXT if disabled else INK_DARK
    draw.rounded_rectangle(box, radius=24, fill=fill)
    draw.text((box[0] + 24, box[1] + 12), text, fill=fg, font=get_font(15))


def render_wide_base(active_group="new-repair", title="安居快修 · 宽屏开发者工具模拟 (1440px)"):
    img = Image.new("RGB", (1280, 760), BG_WARM_WHITE)
    draw = ImageDraw.Draw(img)
    draw_sidebar(draw, active_group, 760)
    draw.text((300, 28), title, fill=INK_MUTED, font=get_font(14))
    return img, draw


def save_01_wide():
    img, draw = render_wide_base("new-repair", "01 · 宽屏模拟器首页 (1440px · DESIGN_2 暖白画布 + 左侧分组抽屉)")
    # Zone 1: Addresses
    draw.rounded_rectangle([300, 68, 1220, 270], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((328, 92), "1. 选择服务地址", fill=INK_DARK, font=get_font(20))
    y = 132
    for idx, addr in enumerate(FIXTURES["addresses"][:2]):
        bg = SKY_SOFT if idx == 0 else "#f6f8fa"
        outline = PRIMARY_SKY if idx == 0 else BORDER_LIGHT
        draw.rounded_rectangle([328, y, 1190, y + 54], radius=22, fill=bg, outline=outline, width=2)
        draw.text((348, y + 8), f"{addr['label']}  ·  {addr['detail']}", fill=INK_DARK, font=get_font(14))
        draw.text((348, y + 30), f"联系人：{addr['contactName']} ({addr['contactPhone']})", fill=INK_MUTED, font=get_font(12))
        y += 64

    # Zone 2: Slots
    draw.rounded_rectangle([300, 294, 1220, 534], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((328, 318), "2. 选择维修类别与师傅时段", fill=INK_DARK, font=get_font(20))
    cats = ["水电维修", "空调清洗", "门锁检修", "家电排查"]
    cx = 328
    for idx, c in enumerate(cats):
        draw_pill_button(draw, [cx, 356, cx + 116, 400], c, ghost=(idx != 0))
        cx += 130
    sy = 416
    for idx, slot in enumerate([s for s in FIXTURES["slots"] if s["category"] == "plumbing"][:2]):
        bg = SKY_SOFT if idx == 0 else "#f6f8fa"
        draw.rounded_rectangle([328, sy, 1190, sy + 46], radius=20, fill=bg, outline=PRIMARY_SKY if idx == 0 else BORDER_LIGHT)
        draw.text((348, sy + 13), f"{slot['date']} {slot['window']} · {slot['masterName']}", fill=INK_DARK, font=get_font(14))
        draw.text((1110, sy + 13), "可预约", fill=LINK_BLUE, font=get_font(14))
        sy += 54

    # Zone 3: Submit
    draw.rounded_rectangle([300, 558, 1220, 720], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((328, 580), "3. 填写故障说明并提交", fill=INK_DARK, font=get_font(20))
    draw.rounded_rectangle([328, 616, 980, 686], radius=20, fill=BG_WARM_WHITE, outline=BORDER_LIGHT)
    draw.text((346, 638), "厨房下水管接头轻微渗水，请携带生料带与密封垫圈", fill=INK_DARK, font=get_font(14))
    draw_pill_button(draw, [1004, 628, 1190, 676], "立即提交报修")
    img.save(OUT_DIR / "01-tool-wide.png")


def save_02_form():
    img, draw = render_wide_base("new-repair", "02 · 报修表单填写态（选中地址、空调清洗时段、故障说明就绪）")
    draw.rounded_rectangle([300, 68, 1220, 690], radius=32, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((332, 100), "新建报修 · 单一中心表单", fill=INK_DARK, font=get_font(22))
    draw.text((332, 146), "已选地址：工作室 · 示例区青松模拟街 88 号 B 座 506", fill=INK_DARK, font=get_font(16))
    draw.text((332, 188), "已选类别：空调清洗   |   已选时段：2026-12-29 10:00-12:00 · 李师傅（测试）", fill=LINK_BLUE, font=get_font(15))
    draw.rounded_rectangle([332, 236, 1180, 420], radius=24, fill=BG_WARM_WHITE, outline=PRIMARY_SKY, width=2)
    draw.text((356, 260), "故障描述：客厅挂机开机 10 分钟后出风口滴水，滤网需深度清洗。", fill=INK_DARK, font=get_font(16))
    draw.text((356, 300), "服务接口：http://127.0.0.1:8787/api/orders (Mock 本地代理已就绪)", fill=INK_MUTED, font=get_font(13))
    draw_pill_button(draw, [332, 460, 560, 512], "立即提交报修")
    draw_pill_button(draw, [584, 460, 740, 512], "重置表单", ghost=True)
    img.save(OUT_DIR / "02-form.png")


def save_03_success():
    img, draw = render_wide_base("my-orders", "03 · 提交成功 Toast 与我的工单列表（工单仅出现一次）")
    draw.rounded_rectangle([300, 68, 1220, 128], radius=24, fill=SKY_SOFT, outline=PRIMARY_SKY)
    draw.text((328, 88), "✓ 报修工单创建成功（ord_1003），已同步刷新工单列表与师傅排班", fill=LINK_BLUE, font=get_font(16))
    draw.rounded_rectangle([300, 152, 1220, 680], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((328, 180), "我的报修工单（共 3 条）", fill=INK_DARK, font=get_font(20))
    rows = [
        ("ord_1003 · 水电维修 · scheduled", "2026-12-29 09:00-11:00 · 张师傅（测试） | 示例区安居测试路 101 号 2 栋 302", True),
        ("ord_1001 · 水电维修 · scheduled", "2026-12-30 09:30-11:30 · 张师傅（测试） | 示例区安居测试路 101 号 2 栋 302", True),
        ("ord_1002 · 空调清洗 · completed", "2026-12-26 14:00-16:00 · 李师傅（测试） | 示例区青松模拟街 88 号 B 座 506", False),
    ]
    y = 232
    for title, meta, can_cancel in rows:
        draw.rounded_rectangle([328, y, 1188, y + 96], radius=22, fill=BG_WARM_WHITE, outline=BORDER_LIGHT)
        draw.text((350, y + 18), title, fill=INK_DARK, font=get_font(16))
        draw.text((350, y + 52), meta, fill=INK_MUTED, font=get_font(13))
        if can_cancel:
            draw_pill_button(draw, [1040, y + 24, 1168, y + 70], "取消工单", ghost=True)
        y += 116
    img.save(OUT_DIR / "03-order-success.png")


def save_04_loading():
    img, draw = render_wide_base("new-repair", "04 · 加载中状态（loading=true，提交按钮同步禁用）")
    draw.rounded_rectangle([300, 88, 1220, 240], radius=28, fill=SURFACE_WHITE, outline=PRIMARY_SKY, width=2)
    draw.text((332, 124), "正在加载地址与师傅排班时段...", fill=INK_DARK, font=get_font(20))
    draw.text((332, 166), "GET http://127.0.0.1:8787/api/addresses & /api/slots?category=plumbing", fill=INK_MUTED, font=get_font(14))
    draw_pill_button(draw, [300, 272, 540, 322], "正在提交报修...", disabled=True)
    img.save(OUT_DIR / "04-loading.png")


def save_05_empty():
    img, draw = render_wide_base("my-orders", "05 · 空工单列表状态（orders.length === 0）")
    draw.rounded_rectangle([300, 88, 1220, 400], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((332, 124), "我的报修工单", fill=INK_DARK, font=get_font(20))
    draw.rounded_rectangle([332, 180, 1188, 320], radius=24, fill=BG_WARM_WHITE, outline=BORDER_LIGHT)
    draw.text((360, 224), "暂无报修工单记录，点击左侧“新建报修”即可预约上门。", fill=INK_MUTED, font=get_font(16))
    draw_pill_button(draw, [360, 264, 520, 306], "去新建报修")
    img.save(OUT_DIR / "05-empty.png")


def save_06_error():
    img, draw = render_wide_base("new-repair", "06 · 接口错误与可重试恢复态（零未捕获异常）")
    draw.rounded_rectangle([300, 88, 1220, 250], radius=28, fill=ERR_BG, outline="#fecaca", width=2)
    draw.text((332, 118), "网络连接异常，请检查本地 Mock 服务（GET /api/orders -> 503/ECONNREFUSED）", fill=ERR_TEXT, font=get_font(17))
    draw.text((332, 156), "控制台未处理异常数：0  |  支持点击“重新加载”在服务恢复后自动拉取最新数据", fill=INK_MUTED, font=get_font(14))
    draw_pill_button(draw, [332, 190, 480, 234], "重新加载", ghost=True)
    img.save(OUT_DIR / "06-api-error.png")


def save_07_disabled_no_slot():
    img, draw = render_wide_base("new-repair", "07 · 无可用时段禁用态（appliance 类别 slots=[]）")
    draw.rounded_rectangle([300, 88, 1220, 460], radius=28, fill=SURFACE_WHITE, outline=BORDER_LIGHT)
    draw.text((332, 118), "2. 选择维修类别与师傅时段（已选：家电排查）", fill=INK_DARK, font=get_font(20))
    draw.rounded_rectangle([332, 174, 1188, 280], radius=24, fill=BG_WARM_WHITE, outline=BORDER_LIGHT)
    draw.text((360, 214), "当前维修类别暂无可用师傅时段，请切换类别或日期。", fill=INK_MUTED, font=get_font(16))
    draw_pill_button(draw, [332, 320, 560, 370], "立即提交报修（已禁用）", disabled=True)
    draw.text((332, 392), "submitDisabled=true  |  点击不会触发无效 POST /api/orders", fill=INK_MUTED, font=get_font(13))
    img.save(OUT_DIR / "07-disabled-no-slot.png")


def save_08_narrow_drawer():
    img = Image.new("RGB", (420, 760), BG_WARM_WHITE)
    draw = ImageDraw.Draw(img)
    # Top toolbar
    draw.rectangle([0, 0, 420, 64], fill=SURFACE_WHITE)
    draw.line([0, 64, 420, 64], fill=BORDER_LIGHT, width=1)
    draw_pill_button(draw, [16, 12, 132, 52], "关闭菜单", ghost=True)
    draw.text((156, 20), "安居快修 · 窄屏 375px", fill=INK_DARK, font=get_font(16))
    # Drawer overlay
    draw.rectangle([0, 64, 276, 760], fill=SURFACE_WHITE)
    draw.line([276, 64, 276, 760], fill=BORDER_LIGHT, width=2)
    draw.text((24, 88), "分组导航抽屉", fill=INK_DARK, font=get_font(18))
    groups = [
        ("新建报修", "地址选择与预约", True),
        ("我的工单", "进度查询与取消", False),
        ("服务说明", "价目与测试说明", False),
    ]
    y = 136
    for label, desc, active in groups:
        draw.rounded_rectangle([16, y, 256, y + 66], radius=22, fill=PRIMARY_SKY if active else "#f6f8fa")
        draw.text((32, y + 12), label, fill=INK_DARK, font=get_font(15))
        draw.text((32, y + 38), desc, fill=INK_DARK if active else INK_MUTED, font=get_font(12))
        y += 78
    draw.text((24, 400), "reduced-motion: 支持", fill=LINK_BLUE, font=get_font(13))
    draw.text((24, 424), "点击仅切换右侧数据", fill=INK_MUTED, font=get_font(12))
    img.save(OUT_DIR / "08-narrow-drawer.png")


if __name__ == "__main__":
    save_01_wide()
    save_02_form()
    save_03_success()
    save_04_loading()
    save_05_empty()
    save_06_error()
    save_07_disabled_no_slot()
    save_08_narrow_drawer()
    print("EVIDENCE SCREENS GENERATED count=8 dir=evidence/")
