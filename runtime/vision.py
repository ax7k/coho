"""Offline image-to-review draft. Only known, unambiguous labels are normalized."""
import base64
import binascii
import io
import json
import re
from engines import WORK

VISION = WORK / "models/vision"
HEADER = {
    "invoice":[("Invoice number", ["invoice","invoice number","invoice no","فاتورة","رقم الفاتورة"]),
               ("PO reference",["po reference","po number","po","مرجع أمر الشراء","رقم أمر الشراء"])],
    "purchase_order":[("PO number",["po number","purchase order number","purchase order","po","رقم أمر الشراء","أمر الشراء"])],
}
TOTALS = {"subtotal":"Subtotal","vat":"VAT","total":"Total","المجموع الفرعي":"Subtotal",
          "الضريبة":"VAT","ضريبة القيمة المضافة":"VAT","الإجمالي":"Total","الاجمالي":"Total"}


def draft(text,kind):
    # Preserve the column order read from the image. Never fabricate financial values.
    fields = HEADER[kind] + [("Currency",["currency","العملة"])]
    labels = {x:name for name, aliases in fields for x in aliases}
    meta,rows,amounts,other = {},[],[],[]
    for raw in text.splitlines():
        line = raw.strip().strip("|").strip()
        if not line or re.fullmatch(r"[-:\s|]+",line) or line.startswith("\x60\x60\x60"):
            continue
        parts=[v.strip() for v in line.split("|")]
        if len(parts)==1:
            parts=re.split(r"\s*[:：]\s*",line,maxsplit=1)
        if len(parts)==2:
            label=parts[0].casefold().strip(" :#.")
            if label in labels and labels[label] not in meta:
                meta[labels[label]]=parts[1]
            elif label in TOTALS:
                amounts.append(f"{TOTALS[label]} | {parts[1]}")
            else:
                other.append(line)
        elif len(parts)>2:
            rows.append(" | ".join(parts))
        else:
            other.append(line)
    result=[f"{name} | {meta.get(name,'')}" for name,_ in fields]
    if not rows:
        rows=["Item | SKU | Qty | Unit price | Amount"]
    return "\n".join(result+[""]+rows+[""]+amounts).strip(),other


def read_input(body):
    from PIL import Image, ImageOps, UnidentifiedImageError
    try:
        info=json.loads(body.decode("utf8"))
        if (not isinstance(info,dict) or not isinstance(info.get("data"),str) or
                not isinstance(info.get("kind"),str) or info["kind"] not in HEADER):
            raise ValueError("Choose an invoice or purchase order image.")
        raw=base64.b64decode(info["data"],validate=True)
        if not 0<len(raw)<=6*1024*1024:
            raise ValueError("Select a PNG or JPEG up to 6 MiB.")
        with Image.open(io.BytesIO(raw),formats=["JPEG","PNG"]) as im:
            if im.width*im.height>18_000_000 or min(im.size)<128 or getattr(im,"n_frames",1)!=1:
                raise ValueError("Use a single-page image from 128 pixels per side to 18 megapixels.")
            im=ImageOps.exif_transpose(im)
            im.thumbnail((1344,1344),Image.Resampling.LANCZOS)
            if "A" in im.getbands() or "transparency" in im.info:
                rgba=im.convert("RGBA")
                background=Image.new("RGB",im.size,"white")
                background.paste(rgba,mask=rgba.getchannel("A"))
                im=background
            return im.convert("RGB"),info["kind"]
    except (OSError,UnidentifiedImageError,Image.DecompressionBombError,binascii.Error,SyntaxError) as exc:
        raise ValueError("Cannot read the image. Choose a standard PNG or JPEG.") from exc


class Vision:
    name="North Micro Vision"
    def __init__(self):
        self.model=None
        self.processor=None

    def close(self):
        self.model=self.processor=None

    def load(self):
        if self.model is not None:
            return
        if not (VISION/"model.safetensors").is_file():
            raise ValueError("Image import requires the optional North Micro Vision weights. Run Setup to install them.")
        import torch
        from transformers import AutoProcessor,AutoModelForImageTextToText
        device="cuda" if torch.cuda.is_available() else "cpu"
        dtype=torch.bfloat16 if device=="cuda" and torch.cuda.is_bf16_supported() else torch.float32
        torch.set_num_threads(6)
        self.processor=AutoProcessor.from_pretrained(VISION,local_files_only=True)
        self.model=AutoModelForImageTextToText.from_pretrained(
            VISION,local_files_only=True,dtype=dtype
        ).to(device).eval()

    def read(self, image, prompt, limit):
        import torch
        p,m=self.processor,self.model
        conversation=[{"role":"user","content":[{"type":"image","image":image},{"type":"text","text":prompt}]}]
        batch=p.apply_chat_template(conversation,tokenize=True,add_generation_prompt=True,
                                    return_tensors="pt",return_dict=True).to(m.device)
        with torch.inference_mode():
            outputs=m.generate(**batch,max_new_tokens=limit,do_sample=False)
        generated=outputs[:,batch.input_ids.shape[1]:]
        if generated.shape[1]>=limit:
            raise ValueError("The scan was cut short. Crop to one smaller table or import a spreadsheet.")
        return p.batch_decode(generated,skip_special_tokens=True)[0]

    def scan(self, image, kind):
        self.load()
        names="Invoice number | <number>\nPO reference | <reference>" if kind=="invoice" else "PO number | <number>"
        prompt=("Extract the document into plain pipe-separated rows. Output only the following rows. "
                "Copy the exact text and numbers. Use - for missing values. Do not translate.\n"+names+
                "\nCurrency | <currency>\nItem | SKU | Qty | Unit price | Amount\n<one row per item>"
                "\nSubtotal | <amount>\nVAT | <amount>\nTotal | <amount>")
        raw=self.read(image,prompt,680)
        text,others=draft(raw,kind)
        if not raw.strip() or len(text)>6400:
            raise ValueError("No usable table. Try a clearer screenshot or paste the text.")
        return {"text":text,"model":self.name,"unmapped":others,"raw":raw}
