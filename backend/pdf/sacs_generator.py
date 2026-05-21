import io
from decimal import Decimal
from datetime import date
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak
from reportlab.pdfgen import canvas
from reportlab.graphics.shapes import Drawing, Circle, Rect, String, Line, Polygon, Group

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
        self.setFont("Helvetica-Bold", 9)
        self.setFillColor(colors.HexColor("#1B4F9B"))
        
        # Header (Top Left: Client Name, Top Right: Date)
        self.drawString(54, 750, getattr(self, "client_name", "AW Client Report"))
        self.drawRightString(letter[0] - 54, 750, getattr(self, "date_str", ""))
        self.setStrokeColor(colors.HexColor("#1B4F9B"))
        self.setLineWidth(1)
        self.line(54, 742, letter[0] - 54, 742)
        
        # Footer
        self.line(54, 50, letter[0] - 54, 50)
        self.setFont("Helvetica", 9)
        self.setFillColor(colors.HexColor("#4A5568"))
        page_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(letter[0] - 54, 35, page_text)
        self.drawString(54, 35, "AW Client Report Portal — SACS | CONFIDENTIAL")
        self.restoreState()

def make_numbered_canvas(client_name: str, date_str: str):
    class CustomNumberedCanvas(NumberedCanvas):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.client_name = client_name
            self.date_str = date_str
    return CustomNumberedCanvas

def generate_sacs_pdf(report_data: dict) -> bytes:
    # 1. Parse client & SACS data
    client = report_data.get("client", {})
    sacs_data = report_data.get("sacs_data", {})
    
    first_name = client.get("first_name", "")
    last_name = client.get("last_name", "")
    client_name = f"{first_name} {last_name}".strip()
    spouse_first = client.get("spouse_first_name")
    spouse_last = client.get("spouse_last_name")
    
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
            # Try to parse ISO date string
            parsed_date = date.fromisoformat(report_date.split("T")[0])
            date_str = parsed_date.strftime("%B %d, %Y")
        except ValueError:
            date_str = report_date
    else:
        date_str = date.today().strftime("%B %d, %Y")
        
    inflow = Decimal(str(sacs_data.get("inflow", 0.00)))
    outflow = Decimal(str(sacs_data.get("outflow", 0.00)))
    excess = inflow - outflow
    
    pr_balance = Decimal(str(sacs_data.get("private_reserve_balance", 0.00)))
    schwab_balance = Decimal(str(sacs_data.get("schwab_balance", 0.00)))
    pr_target = Decimal(str(sacs_data.get("private_reserve_target", 0.00)))
    
    monthly_expense = Decimal(str(client.get("monthly_expense_budget", 0.00)))
    deductibles = Decimal(str(client.get("insurance_deductibles", 0.00)))
    
    floor_amount_val = Decimal(str(client.get("floor_amount", 1000.00)))

    # --- Start PDF Generation ---
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=72,
        bottomMargin=72
    )

    styles = getSampleStyleSheet()
    
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=20,
        leading=24,
        textColor=colors.HexColor('#1B4F9B'),
        alignment=1, # Center
        spaceAfter=30
    )
    
    h1_style = ParagraphStyle(
        'SectionHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=colors.HexColor('#1B4F9B'),
        spaceBefore=15,
        spaceAfter=15,
        keepWithNext=True
    )
    
    body_style = ParagraphStyle(
        'BodyTextDark',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10.5,
        leading=15,
        textColor=colors.HexColor('#1E293B')
    )

    story = []

    # ==================== PAGE 1 ====================
    story.append(Spacer(1, 10))
    story.append(Paragraph("Simple Automated Cash Flow System (SACS)", title_style))
    story.append(Spacer(1, 10))
    
    # Create the Cash Flow Diagram Drawing Flowable
    dwg = Drawing(500, 480)
    
    # Draw Inflow circle (Green)
    dwg.add(Circle(100, 330, 65, fillColor=colors.HexColor('#DCFCE7'), strokeColor=colors.HexColor('#22C55E'), strokeWidth=3))
    dwg.add(String(100, 355, "INFLOW", textAnchor='middle', fillColor=colors.HexColor('#15803D'), fontSize=12, fontName='Helvetica-Bold'))
    dwg.add(String(100, 330, f"${inflow:,.2f}/mo", textAnchor='middle', fillColor=colors.HexColor('#166534'), fontSize=13, fontName='Helvetica-Bold'))
    dwg.add(String(100, 310, "Take-home Pay", textAnchor='middle', fillColor=colors.HexColor('#166534'), fontSize=8.5, fontName='Helvetica-Bold'))
    dwg.add(String(100, 285, f"Floor: ${floor_amount_val:,.0f}", textAnchor='middle', fillColor=colors.HexColor('#15803D'), fontSize=8, fontName='Helvetica-Bold'))
    
    # Draw Outflow circle (Red)
    dwg.add(Circle(400, 330, 65, fillColor=colors.HexColor('#FEE2E2'), strokeColor=colors.HexColor('#EF4444'), strokeWidth=3))
    dwg.add(String(400, 355, "OUTFLOW", textAnchor='middle', fillColor=colors.HexColor('#B91C1C'), fontSize=12, fontName='Helvetica-Bold'))
    dwg.add(String(400, 330, f"${outflow:,.2f}/mo", textAnchor='middle', fillColor=colors.HexColor('#991B1B'), fontSize=13, fontName='Helvetica-Bold'))
    dwg.add(String(400, 310, "Monthly Expenses", textAnchor='middle', fillColor=colors.HexColor('#991B1B'), fontSize=8.5, fontName='Helvetica-Bold'))
    dwg.add(String(400, 285, f"Floor: ${floor_amount_val:,.0f}", textAnchor='middle', fillColor=colors.HexColor('#B91C1C'), fontSize=8, fontName='Helvetica-Bold'))
    
    # Horizontal Red Arrow (Inflow to Outflow)
    dwg.add(Line(165, 330, 335, 330, strokeColor=colors.HexColor('#EF4444'), strokeWidth=3.5))
    # Arrowhead pointing right at 335
    dwg.add(Polygon(points=[335, 330, 323, 336, 323, 324], fillColor=colors.HexColor('#EF4444'), strokeColor=colors.HexColor('#EF4444')))
    # Red X bubble on horizontal arrow
    dwg.add(Circle(290, 330, 11, fillColor=colors.white, strokeColor=colors.HexColor('#EF4444'), strokeWidth=2))
    dwg.add(String(290, 326, "X", textAnchor='middle', fillColor=colors.HexColor('#EF4444'), fontSize=11, fontName='Helvetica-Bold'))
    
    # Vertical Blue Arrow (Gap between Inflow/Outflow down to Private Reserve)
    dwg.add(Line(250, 330, 250, 180, strokeColor=colors.HexColor('#1B4F9B'), strokeWidth=3.5))
    # Arrowhead pointing down at 180
    dwg.add(Polygon(points=[250, 180, 244, 192, 256, 192], fillColor=colors.HexColor('#1B4F9B'), strokeColor=colors.HexColor('#1B4F9B')))
    
    # Draw Private Reserve Rectangle (Blue)
    dwg.add(Rect(150, 70, 200, 100, fillColor=colors.HexColor('#EFF6FF'), strokeColor=colors.HexColor('#1B4F9B'), strokeWidth=3, rx=10, ry=10))
    dwg.add(String(250, 142, "PRIVATE RESERVE", textAnchor='middle', fillColor=colors.HexColor('#1E3A8A'), fontSize=12, fontName='Helvetica-Bold'))
    dwg.add(String(250, 118, f"${excess:,.2f}/mo", textAnchor='middle', fillColor=colors.HexColor('#1E3A8A'), fontSize=15, fontName='Helvetica-Bold'))
    dwg.add(String(250, 96, "Monthly Transfer to Savings", textAnchor='middle', fillColor=colors.HexColor('#1E3A8A'), fontSize=8.5, fontName='Helvetica-Bold'))
    dwg.add(String(250, 80, f"Floor: ${floor_amount_val:,.0f}", textAnchor='middle', fillColor=colors.HexColor('#1B4F9B'), fontSize=7.5, fontName='Helvetica-Bold'))
    
    story.append(dwg)
    
    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "<b>Diagram Legend:</b> The SACS framework isolates <b>Inflows</b> (Take-home Pay) from <b>Outflows</b> (Monthly Expenses). "
        "The red restricted arrow signifies that spending is strictly budgeted, and the remaining <b>Excess Cash Flow</b> is systematically "
        "routed down into your <b>Private Reserve</b> savings, keeping all accounts above their protective floor baseline.",
        body_style
    ))
    
    story.append(PageBreak())

    # ==================== PAGE 2 ====================
    story.append(Spacer(1, 10))
    story.append(Paragraph("Savings and Reserves Summary", h1_style))
    story.append(Spacer(1, 10))
    
    # Styles for tables
    label_style = ParagraphStyle(
        'BoxLabel',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=14,
        textColor=colors.HexColor('#1E3A8A')
    )
    
    number_style = ParagraphStyle(
        'BoxNumber',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=24,
        leading=28,
        textColor=colors.HexColor('#1B4F9B'),
        spaceBefore=5,
        spaceAfter=5
    )
    
    desc_style = ParagraphStyle(
        'BoxDesc',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor('#475569')
    )
    
    breakdown_style = ParagraphStyle(
        'BoxBreakdown',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor('#1B4F9B'),
        spaceBefore=4
    )

    # Box 1: Private Reserve Balance
    box1_content = [
        [Paragraph("Private Reserve Balance", label_style)],
        [Paragraph(f"${pr_balance:,.2f}", number_style)],
        [Paragraph("Current available liquid cash held in your protective bank savings reserves.", desc_style)]
    ]
    t_box1 = Table(box1_content, colWidths=[490])
    t_box1.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#EFF6FF')),
        ('BOX', (0,0), (-1,-1), 1.5, colors.HexColor('#1B4F9B')),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 15),
        ('RIGHTPADDING', (0,0), (-1,-1), 15),
    ]))
    
    # Box 2: Investment Account (Schwab)
    box2_content = [
        [Paragraph("Investment Account (Schwab)", label_style)],
        [Paragraph(f"${schwab_balance:,.2f}", number_style)],
        [Paragraph("Brokerage and market investment portfolio balances managed by Charles Schwab.", desc_style)]
    ]
    t_box2 = Table(box2_content, colWidths=[490])
    t_box2.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#F8FAFC')),
        ('BOX', (0,0), (-1,-1), 1.5, colors.HexColor('#64748B')),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 15),
        ('RIGHTPADDING', (0,0), (-1,-1), 15),
    ]))
    
    # Box 3: Private Reserve Target
    breakdown_text = f"6 months expenses: ${monthly_expense * 6:,.2f} + Insurance deductibles: ${deductibles:,.2f} = ${pr_target:,.2f}"
    
    box3_content = [
        [Paragraph("Private Reserve Target", label_style)],
        [Paragraph(f"${pr_target:,.2f}", number_style)],
        [Paragraph("Your custom calculated emergency target threshold. Formula breakdown:", desc_style)],
        [Paragraph(breakdown_text, breakdown_style)]
    ]
    t_box3 = Table(box3_content, colWidths=[490])
    t_box3.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor('#EFF6FF')),
        ('BOX', (0,0), (-1,-1), 2, colors.HexColor('#1B4F9B')),
        ('TOPPADDING', (0,0), (-1,-1), 12),
        ('BOTTOMPADDING', (0,0), (-1,-1), 12),
        ('LEFTPADDING', (0,0), (-1,-1), 15),
        ('RIGHTPADDING', (0,0), (-1,-1), 15),
    ]))

    story.append(t_box1)
    story.append(Spacer(1, 15))
    story.append(t_box2)
    story.append(Spacer(1, 15))
    story.append(t_box3)
    
    story.append(Spacer(1, 20))
    
    # Funding Level Diagnostic
    funding_gap = pr_target - pr_balance if pr_target > pr_balance else Decimal("0.00")
    if funding_gap == 0:
        diag_msg = "<b>Status:</b> Your reserve accounts are fully funded! Excellent job maintaining your reserves above the target."
    else:
        diag_msg = f"<b>Status:</b> Your reserve accounts are currently underfunded by <b>${funding_gap:,.2f}</b> to meet the custom target. We recommend allocating excess savings to build this balance."
        
    story.append(Paragraph(diag_msg, body_style))

    # Build PDF
    canvas_factory = make_numbered_canvas(client_full_name, date_str)
    doc.build(story, canvasmaker=canvas_factory)
    
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
