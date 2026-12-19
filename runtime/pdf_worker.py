"""One short-lived process per PDF page. No document actions, files or URLs."""
import base64
import io
import json
import math
import re
import sys

MAX_PAGES = 20
NUMBER = r"(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,3})?"
SEP = r"(?: *\| *| +)"
LABEL = re.compile(r"(invoice number|po number|purchase order number|po reference|currency)"
                   r"(?: *[|:] *| +)([a-z0-9._/#-]{1,64})", re.I|re.ASCII)
HEAD = re.compile(SEP.join((r"(?:item|description)",r"(?:sku|item code)",r"(?:qty|quantity)",
                            r"unit price",r"(?:amount|line total)")),re.I)
ROW = re.compile(SEP.join([r"([^|]{1,100}?)",r"([a-zA-Z0-9./_-]{1,40}|[–—])"]+[f"({NUMBER})"]*3))
TOTAL = re.compile(r"(subtotal|vat|total)(?: *[|:] *| +)("+NUMBER+r")",re.I)

def native_table(text,kind):
    """Support a strict, single English table. Any uncertain row requires visual review or OCR."""
    if not text or len(text)>12000:
        return ""
    lines=[" ".join(line.split()) for line in text.splitlines() if line.strip()]
    required={"currency","po number"} if kind in ("po","purchase_order") else {"currency","invoice number","po reference"}
    header=[i for i,line in enumerate(lines) if HEAD.fullmatch(line)]
    if len(header)!=1:
        return ""
    fields={}
    for line in lines[:header[0]]:
        m=LABEL.fullmatch(line)
        if m:
            label=m[1].lower().replace("purchase order number","po number")
            if label in fields or label not in required:
                return ""
            fields[label]=m[2]
    if fields.keys()!=required or fields["currency"].upper()!="AED":
        return ""
    rows=[]
    totals={}
    for line in lines[header[0]+1:]:
        total=TOTAL.fullmatch(line)
        if total:
            key=total[1].lower()
            if key in totals:
                return ""
            totals[key]=total[2]
        elif not totals:
            m=ROW.fullmatch(line)
            if not m:
                return ""
            item,code,qty,price,amount=m.groups()
            # Ambiguous free text ending in a word is not a reliable SKU.
            if "|" not in line and code not in ("-","–","—") and not re.search(r"\d",code):
                return ""
            rows.append(" | ".join((item.strip(),code,qty,price,amount)))
        elif "total" not in totals or not re.fullmatch(r"(?:page )?[0-9]+ *(?:/|of) *[0-9]+",line,re.I):
            return ""
    if not 1<=len(rows)<=20 or totals.keys()!={"subtotal","vat","total"}:
        return ""
    labels={"po number":"PO number","po reference":"PO reference","invoice number":"Invoice number","currency":"Currency",
            "subtotal":"Subtotal","vat":"VAT","total":"Total"}
    result=[labels[k]+" | "+v for k,v in fields.items()]
    result+=["","Item | SKU | Qty | Unit price | Amount",*rows,""]
    result+=[labels[k]+" | "+v for k,v in totals.items()]
    return "\n".join(result)

def render(data,page_number,kind):
    import pypdfium2 as pdf
    try:
        doc=pdf.PdfDocument(data)
    except pdf.PdfiumError:
        raise ValueError("Cannot open this PDF. Choose an unlocked, readable file.") from None
    with doc:
        count=len(doc)
        if not 1<=count<=MAX_PAGES:
            raise ValueError("Choose a PDF with 1 to 20 pages.")
        if not 1<=page_number<=count:
            raise ValueError("That page is outside this PDF.")
        page=doc[page_number-1]
        w,h=page.get_size()
        if any(not math.isfinite(x) or x<5 or x>14400 for x in (w,h)) or max(w,h)>10*min(w,h):
            raise ValueError("This PDF page has unusual dimensions. Try importing a page image.")
        scale=1500/max(w,h)
        bitmap=page.render(scale=scale,draw_annots=False)
        buffer=io.BytesIO()
        bitmap.to_pil().convert("RGB").save(buffer,"JPEG",quality=91,subsampling=0)
        bitmap.close()
        text=""
        try:
            tp=page.get_textpage()
            if tp.count_chars()<=12000:
                text=native_table(tp.get_text_bounded(),kind)
            tp.close()
        except Exception:
            pass  # A page preview still supports manual entry or an explicit scan.
        page.close()
        return {"pages":count,"page":page_number,"preview":base64.b64encode(buffer.getvalue()).decode("ascii"),"text":text}

if __name__=="__main__":
    try:
        payload=sys.stdin.buffer.read(10*1024*1024+1)
        if len(payload)>10*1024*1024 or not payload.startswith(b"%PDF-"):
            raise ValueError("Choose a readable PDF up to 10 MiB.")
        result=render(payload,int(sys.argv[1]),sys.argv[2])
    except ImportError:
        result={"error":"PDF support is missing. Run setup or import a page image."}
    except ValueError as exc:
        result={"error":str(exc) if type(exc) is ValueError else "Check the PDF format."}
    except Exception:
        result={"error":"Cannot render this page. Try a page image instead."}
    print(json.dumps(result,ensure_ascii=True))
