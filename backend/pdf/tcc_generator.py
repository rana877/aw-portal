import io
from decimal import Decimal
from datetime import date
from reportlab.lib.pagesizes import letter, landscape
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Spacer, PageBreak
from reportlab.pdfgen import canvas
from reportlab.graphics.shapes import Drawing, Rect, String, Line, Group

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_page_number(num_pages)
            super().showPage()
        super().save()

    def draw_page_number(self, page_count):
        self.saveState()
        self.setFont("Helvetica-Bold", 10)
        self.setFillColor(colors.HexColor("#1B4F9B"))
        
        # Header (Top Left: Client Name, Center: Title, Top Right: Date)
        client_name = getattr(self, "client_full_name", "AW Client")
        date_str = getattr(self, "date_str", "")
        
        self.drawString(36, 570, f"Client: {client_name}")
        self.drawCentredString(792 / 2, 570, "Total Client Chart (TCC)")
        self.drawRightString(792 - 36, 570, date_str)
        
        self.setStrokeColor(colors.HexColor("#1B4F9B"))
        self.setLineWidth(1.5)
        self.line(36, 558, 792 - 36, 558)
        
        # Footer
        self.line(36, 42, 792 - 36, 42)
        self.setFont("Helvetica", 9)
        self.setFillColor(colors.HexColor("#475569"))
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(792 - 36, 28, page_text)
        self.drawString(36, 28, "AW Client Report Portal — TCC | CONFIDENTIAL — Prepared for Internal & Client Review")
        self.restoreState()

def make_numbered_canvas(client_full_name: str, date_str: str):
    class CustomNumberedCanvas(NumberedCanvas):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.client_full_name = client_full_name
            self.date_str = date_str
    return CustomNumberedCanvas

def generate_tcc_pdf(report_data: dict) -> bytes:
    # 1. Parse data from dict
    client_info = report_data.get("client", {})
    balances_list = report_data.get("balances", [])
    
    first_name = client_info.get("first_name", "")
    last_name = client_info.get("last_name", "")
    client_name = f"{first_name} {last_name}".strip()
    spouse_first = client_info.get("spouse_first_name")
    spouse_last = client_info.get("spouse_last_name")
    
    if spouse_first:
        spouse_name = f"{spouse_first} {spouse_last or last_name}".strip()
        client_full_name = f"{client_name} & {spouse_name}"
    else:
        client_full_name = client_name
        
    # Date formatting
    report_date = report_data.get("report_date")
    if isinstance(report_date, date):
        date_str = report_date.strftime("%B %d, %Y")
    elif isinstance(report_date, str):
        try:
            parsed_date = date.fromisoformat(report_date.split("T")[0])
            date_str = parsed_date.strftime("%B %d, %Y")
        except ValueError:
            date_str = report_date
    else:
        date_str = date.today().strftime("%B %d, %Y")

    # Deduplicate balances — each account should appear exactly once.
    # Keyed by (type, subtype, owner, last4) to eliminate duplicate rows from the caller.
    seen_keys: set = set()
    unique_balances = []
    for item in balances_list:
        acc_info = item.get("account", {})
        key = (
            acc_info.get("account_type"),
            acc_info.get("account_subtype"),
            acc_info.get("owner"),
            acc_info.get("account_last4"),
        )
        if key not in seen_keys:
            seen_keys.add(key)
            unique_balances.append(item)
    balances_list = unique_balances

    # Group accounts by category
    c1_retirement = []
    c2_retirement = []
    non_retirement = []
    trust_assets = []
    liabilities = []

    c1_ret_total = Decimal("0.00")
    c2_ret_total = Decimal("0.00")
    non_ret_total = Decimal("0.00")
    trust_total = Decimal("0.00")
    liabilities_total = Decimal("0.00")

    for item in balances_list:
        acc = item.get("account", {})
        bal = Decimal(str(item.get("balance", 0.00)))
        cash = item.get("cash_balance")
        cash_val = Decimal(str(cash)) if cash is not None else None
        zillow = item.get("zillow_value")
        zillow_val = Decimal(str(zillow)) if zillow is not None else None
        
        acc_type = acc.get("account_type")
        owner = acc.get("owner")
        subtype = acc.get("account_subtype", "")
        last4 = acc.get("account_last4", "")
        interest = acc.get("interest_rate")
        
        record = {
            "subtype": subtype,
            "last4": last4,
            "balance": bal,
            "cash_balance": cash_val,
            "zillow_value": zillow_val,
            "interest_rate": interest
        }
        
        if acc_type == "retirement":
            if owner == "client2":
                c2_retirement.append(record)
                c2_ret_total += bal
            else:
                # default to client1 or joint
                if owner == "joint":
                    # Split 50/50
                    split_bal = bal / 2
                    c1_retirement.append({**record, "balance": split_bal, "label_suffix": " (Joint 50%)"})
                    c2_retirement.append({**record, "balance": split_bal, "label_suffix": " (Joint 50%)"})
                    c1_ret_total += split_bal
                    c2_ret_total += split_bal
                else:
                    c1_retirement.append(record)
                    c1_ret_total += bal
        elif acc_type == "non_retirement":
            non_retirement.append(record)
            non_ret_total += bal
        elif acc_type == "trust":
            trust_assets.append(record)
            # For trust accounts, ALWAYS use zillow_value (property valuation), never fall back to balance
            trust_total += zillow_val if zillow_val is not None else Decimal("0.00")
        elif acc_type == "liability":
            liabilities.append(record)
            liabilities_total += bal

    # Grand Total Net Worth (excludes liabilities)
    grand_total_net_worth = c1_ret_total + c2_ret_total + non_ret_total + trust_total

    # --- Start PDF Design ---
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(letter),
        leftMargin=36,
        rightMargin=36,
        topMargin=54,
        bottomMargin=36
    )

    story = []
    
    # We will build the entire 4-quadrant layout as a single premium vector Drawing
    # Canvas is 720 wide, 480 high. (0,0) is bottom-left
    dwg = Drawing(720, 480)
    
    # Helper to draw rounded rectangle easily
    def rounded_rect(x, y, w, h, fill, stroke, stroke_w=1, r=6):
        dwg.add(Rect(
            x, y, w, h, rx=r, ry=r,
            fillColor=colors.HexColor(fill),
            strokeColor=colors.HexColor(stroke),
            strokeWidth=stroke_w
        ))

    # Helper to draw centered text
    def draw_text_centered(text, x, y, font="Helvetica-Bold", size=10, color="#1E293B"):
        dwg.add(String(
            x, y, text,
            textAnchor="middle",
            fontName=font,
            fontSize=size,
            fillColor=colors.HexColor(color)
        ))

    # Helper to draw left/right row details (Ledger Style)
    def draw_ledger_row(x_box, y_row, label, amount, details_str=None, text_color="#1E293B"):
        # Truncate label to keep layout stable
        max_chars = 24
        if len(label) > max_chars:
            label = label[:max_chars-3] + "..."
            
        dwg.add(String(
            x_box + 12, y_row + 4, label,
            fontName="Helvetica-Bold",
            fontSize=8,
            fillColor=colors.HexColor(text_color)
        ))
        dwg.add(String(
            x_box + 218, y_row + 4, f"${amount:,.2f}",
            textAnchor="end",
            fontName="Helvetica-Bold",
            fontSize=8.5,
            fillColor=colors.HexColor("#1B4F9B")
        ))
        if details_str:
            dwg.add(String(
                x_box + 12, y_row - 5, details_str,
                fontName="Helvetica",
                fontSize=7,
                fillColor=colors.HexColor("#64748B")
            ))

    # Helper to draw a quadrant box with title
    def draw_quadrant_outline(x, y, w, h, title_text, header_bg="#1B4F9B"):
        rounded_rect(x, y, w, h, "#FFFFFF", "#E2E8F0", stroke_w=1.5, r=8)
        # Header strip inside the box
        dwg.add(Rect(
            x, y + h - 28, w, 28, rx=0, ry=0,
            fillColor=colors.HexColor(header_bg),
            strokeColor=colors.HexColor(header_bg)
        ))
        # Redraw top curves by adding small circles/rect to mask the sharp strip corners
        rounded_rect(x, y + h - 28, w, 28, header_bg, header_bg, stroke_w=0, r=8)
        # Cover bottom part of rounded mask so it is square at the header bottom
        dwg.add(Rect(
            x, y + h - 28, w, 14,
            fillColor=colors.HexColor(header_bg),
            strokeColor=colors.HexColor(header_bg)
        ))
        
        draw_text_centered(title_text.upper(), x + w/2, y + h - 18, font="Helvetica-Bold", size=10, color="#FFFFFF")

    # Helper to draw the account rows dynamically to fit space perfectly without overflow
    def draw_accounts_list(x_box, y_start, space_h, accounts_list):
        if not accounts_list:
            draw_text_centered("No Active Accounts Registered", x_box + 115, y_start + space_h/2 - 3, font="Helvetica-Oblique", size=9, color="#94A3B8")
            return
            
        n = len(accounts_list)
        # Calculate dynamic row height
        max_row_h = 26
        row_h = min(max_row_h, space_h / n)
        
        for idx, acc in enumerate(accounts_list):
            y_row = y_start + space_h - (idx + 1) * row_h + (row_h - 10) / 2
            
            suffix = acc.get("label_suffix", "")
            last4_str = f" (...{acc['last4']})" if acc.get("last4") else ""
            lbl = f"{acc['subtype']}{last4_str}{suffix}"
            
            details = None
            if acc.get("interest_rate") is not None:
                details = f"Interest Rate: {acc['interest_rate']}%"
            elif acc.get("cash_balance") is not None:
                details = f"Cash Component: ${acc['cash_balance']:,.2f}"
                
            draw_ledger_row(x_box, y_row, lbl, acc["balance"], details_str=details)

    # --- TOP ROW ---
    # Col 1: Client 1 Retirement (x = 0 to 230, y = 165 to 465, height = 300)
    draw_quadrant_outline(0, 165, 230, 300, f"{first_name}'s Retirement", header_bg="#1B4F9B")
    # Client 1 Info Green Bubble
    c1_age_str = f" | Age: {client_info.get('client1_age')}" if client_info.get("client1_age") else ""
    c1_dob = client_info.get("client1_dob")
    c1_dob_str = f" | DOB: {c1_dob.strftime('%m/%d/%Y')}" if isinstance(c1_dob, date) else (f" | DOB: {c1_dob}" if c1_dob else "")
    c1_ssn = f" | SSN last 4: {client_info.get('client1_ssn_last4')}" if client_info.get("client1_ssn_last4") else ""
    
    rounded_rect(8, 388, 214, 42, "#DCFCE7", "#22C55E", stroke_w=1, r=4)
    dwg.add(String(16, 412, f"Profile: {first_name} {last_name}", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#166534")))
    dwg.add(String(16, 396, f"Details: {c1_age_str}{c1_dob_str}{c1_ssn}".strip(" |"), fontName="Helvetica", fontSize=7, fillColor=colors.HexColor("#15803D")))
    
    # Gray Summary Box
    rounded_rect(8, 173, 214, 28, "#F1F5F9", "#CBD5E1", stroke_w=1, r=4)
    dwg.add(String(16, 183, "Retirement Total:", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#334155")))
    dwg.add(String(214, 183, f"${c1_ret_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=10, fillColor=colors.HexColor("#1E293B")))
    
    # Inner accounts (y: 210 to 380, height: 170)
    draw_accounts_list(0, 210, 170, c1_retirement)

    # Col 2: Client 2 Retirement (x = 245 to 475, y = 165 to 465, height = 300)
    spouse_title = f"{spouse_first}'s Retirement" if spouse_first else "Spouse Retirement"
    draw_quadrant_outline(245, 165, 230, 300, spouse_title, header_bg="#1B4F9B")
    
    if spouse_first:
        # Client 2 Info Green Bubble
        c2_age_str = f" | Age: {client_info.get('client2_age')}" if client_info.get("client2_age") else ""
        c2_dob = client_info.get("client2_dob")
        c2_dob_str = f" | DOB: {c2_dob.strftime('%m/%d/%Y')}" if isinstance(c2_dob, date) else (f" | DOB: {c2_dob}" if c2_dob else "")
        c2_ssn = f" | SSN last 4: {client_info.get('client2_ssn_last4')}" if client_info.get("client2_ssn_last4") else ""
        
        rounded_rect(253, 388, 214, 42, "#DCFCE7", "#22C55E", stroke_w=1, r=4)
        dwg.add(String(261, 412, f"Profile: {spouse_first} {spouse_last or last_name}", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#166534")))
        dwg.add(String(261, 396, f"Details: {c2_age_str}{c2_dob_str}{c2_ssn}".strip(" |"), fontName="Helvetica", fontSize=7, fillColor=colors.HexColor("#15803D")))
        
        # Gray Summary Box
        rounded_rect(253, 173, 214, 28, "#F1F5F9", "#CBD5E1", stroke_w=1, r=4)
        dwg.add(String(261, 183, "Retirement Total:", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#334155")))
        dwg.add(String(459, 183, f"${c2_ret_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=10, fillColor=colors.HexColor("#1E293B")))
        
        # Inner accounts
        draw_accounts_list(245, 210, 170, c2_retirement)
    else:
        # Spouseless Placeholder
        rounded_rect(253, 210, 214, 220, "#F8FAFC", "#E2E8F0", stroke_w=1, r=6)
        draw_text_centered("No Spouse Registered", 360, 330, font="Helvetica-Bold", size=11, color="#64748B")
        draw_text_centered("Spouse profile details and linked accounts", 360, 310, font="Helvetica", size=8.5, color="#94A3B8")
        draw_text_centered("are not configured in the database CRM.", 360, 296, font="Helvetica", size=8.5, color="#94A3B8")
        
        # Gray Summary Box (Empty)
        rounded_rect(253, 173, 214, 28, "#F1F5F9", "#CBD5E1", stroke_w=1, r=4)
        dwg.add(String(261, 183, "Retirement Total:", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#94A3B8")))
        dwg.add(String(459, 183, "$0.00", textAnchor="end", fontName="Helvetica-Bold", fontSize=10, fillColor=colors.HexColor("#94A3B8")))

    # Col 3: Liabilities (x = 490 to 720, y = 165 to 465, height = 300)
    draw_quadrant_outline(490, 165, 230, 300, "Liabilities & Debts", header_bg="#991B1B") # Red header to signify debt
    # Red Warning Top Box
    rounded_rect(498, 388, 214, 42, "#FEF2F2", "#FCA5A5", stroke_w=1, r=4)
    dwg.add(String(506, 412, "Liability Management Baseline", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#991B1B")))
    dwg.add(String(506, 396, "Debts are tracked separately & not subtracted.", fontName="Helvetica", fontSize=7.5, fillColor=colors.HexColor("#B91C1C")))
    
    # Gray Summary Box
    rounded_rect(498, 173, 214, 28, "#F1F5F9", "#CBD5E1", stroke_w=1, r=4)
    dwg.add(String(506, 183, "Total Liabilities:", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#334155")))
    dwg.add(String(704, 183, f"${liabilities_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=10, fillColor=colors.HexColor("#991B1B")))
    
    # Inner accounts (y: 210 to 380, height: 170)
    draw_accounts_list(490, 210, 170, liabilities)

    # --- BOTTOM ROW ---
    # Bottom Left: Non-Retirement (x = 0 to 230, y = 10 to 140, height = 130)
    draw_quadrant_outline(0, 10, 230, 140, "Non-Retirement", header_bg="#1B4F9B")
    
    # Gray Summary Box
    rounded_rect(8, 18, 214, 24, "#F1F5F9", "#CBD5E1", stroke_w=1, r=4)
    dwg.add(String(16, 26, "Non-Retirement Total:", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#334155")))
    dwg.add(String(214, 26, f"${non_ret_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=9, fillColor=colors.HexColor("#1E293B")))
    
    # Accounts space (y: 48 to 108, height: 60)
    draw_accounts_list(0, 48, 60, non_retirement)

    # Center: Trust (x = 245 to 475, y = 10 to 140, height = 130)
    # Special beautiful Greenish/Teal styling to stand out as Center Trust
    draw_quadrant_outline(245, 10, 230, 140, "Trust & Property", header_bg="#115E59") # Teal Header
    
    # Zillow/Value Summary Box
    rounded_rect(253, 18, 214, 24, "#F0FDF4", "#A7F3D0", stroke_w=1, r=4)
    dwg.add(String(261, 26, "Trust Value Basis:", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#115E59")))
    dwg.add(String(459, 26, f"${trust_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=9, fillColor=colors.HexColor("#065F46")))
    
    # Center content: Property & Zillow details
    trust_acc = trust_assets[0] if trust_assets else {}
    property_addr = client_info.get("property_address") or trust_acc.get("subtype") or "No Trust Real Estate Configured"
    zestimate = trust_acc.get("zillow_value") or trust_total
    
    # Split property address into two lines if too long
    addr_line1 = property_addr
    addr_line2 = ""
    if len(property_addr) > 28:
        parts = property_addr.split(",")
        if len(parts) > 1:
            addr_line1 = parts[0].strip()
            addr_line2 = ",".join(parts[1:]).strip()
            if len(addr_line2) > 28:
                addr_line2 = addr_line2[:25] + "..."
        else:
            addr_line1 = property_addr[:25] + "..."
            
    dwg.add(String(360, 92, "PRIMARY TRUST ASSET", textAnchor="middle", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#115E59")))
    dwg.add(String(360, 78, addr_line1, textAnchor="middle", fontName="Helvetica", fontSize=8, fillColor=colors.HexColor("#1E293B")))
    if addr_line2:
        dwg.add(String(360, 66, addr_line2, textAnchor="middle", fontName="Helvetica", fontSize=8, fillColor=colors.HexColor("#475569")))
        dwg.add(String(360, 52, f"Zillow Zestimate: ${zestimate:,.2f}", textAnchor="middle", fontName="Helvetica-Bold", fontSize=8, fillColor=colors.HexColor("#0F766E")))
    else:
        dwg.add(String(360, 60, f"Zillow Zestimate: ${zestimate:,.2f}", textAnchor="middle", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#0F766E")))

    # Bottom Right: Grand Total Net Worth Box (x = 490 to 720, y = 10 to 140, height = 130)
    rounded_rect(490, 10, 230, 140, "#F1F5F9", "#1B4F9B", stroke_w=2, r=8)
    
    # Title strip inside
    dwg.add(Rect(
        490, 112, 230, 28, rx=0, ry=0,
        fillColor=colors.HexColor("#1B4F9B"),
        strokeColor=colors.HexColor("#1B4F9B")
    ))
    rounded_rect(490, 112, 230, 28, "#1B4F9B", "#1B4F9B", stroke_w=0, r=8)
    dwg.add(Rect(
        490, 112, 230, 14,
        fillColor=colors.HexColor("#1B4F9B"),
        strokeColor=colors.HexColor("#1B4F9B")
    ))
    draw_text_centered("COMBINED TOTAL NET WORTH", 605, 122, font="Helvetica-Bold", size=9, color="#FFFFFF")
    
    # Grand Total Value (Large text)
    draw_text_centered(f"${grand_total_net_worth:,.2f}", 605, 82, font="Helvetica-Bold", size=18, color="#1B4F9B")
    
    # Breakdown label
    draw_text_centered("Breakdown: C1 Ret + C2 Ret + Non-Ret + Trust", 605, 60, font="Helvetica", size=7, color="#475569")
    
    # Liabilities shown separately below
    rounded_rect(498, 18, 214, 24, "#FEF2F2", "#FCA5A5", stroke_w=1, r=4)
    dwg.add(String(506, 26, "Total Liabilities (Separate):", fontName="Helvetica-Bold", fontSize=7.5, fillColor=colors.HexColor("#991B1B")))
    dwg.add(String(704, 26, f"${liabilities_total:,.2f}", textAnchor="end", fontName="Helvetica-Bold", fontSize=8.5, fillColor=colors.HexColor("#B91C1C")))
    
    story.append(dwg)
    
    # Build document
    canvas_factory = make_numbered_canvas(client_full_name, date_str)
    doc.build(story, canvasmaker=canvas_factory)
    
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
