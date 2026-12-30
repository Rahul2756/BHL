import base64
import json
import sys
import traceback
import cv2
import numpy as np
from rapidocr_onnxruntime import RapidOCR


def estimate_skew_angle_deg(img_bgr: np.ndarray) -> float:
    """Estimates page tilt angle in [-12, +12] deg using dominant near-horizontal edges."""
    try:
        gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 50, 150, apertureSize=3)
        min_len = max(40, int(img_bgr.shape[1] * 0.14))
        lines = cv2.HoughLinesP(edges, 1, np.pi / 180.0, threshold=80, minLineLength=min_len, maxLineGap=15)
        if lines is None:
            return 0.0
        angles = []
        for l in lines[:250]:
            x1, y1, x2, y2 = l[0]
            dx = x2 - x1
            dy = y2 - y1
            if abs(dx) < 10:
                continue
            deg = float(np.degrees(np.arctan2(dy, dx)))
            if -12.0 <= deg <= 12.0:
                angles.append(deg)
        if len(angles) < 4:
            return 0.0
        med = float(np.median(angles))
        return med if 0.45 <= abs(med) <= 12.0 else 0.0
    except Exception:
        return 0.0


def deskew_if_needed(img_bgr: np.ndarray) -> tuple[np.ndarray, float]:
    angle = estimate_skew_angle_deg(img_bgr)
    if angle == 0.0:
        return img_bgr, 0.0
    h, w = img_bgr.shape[:2]
    center = (w / 2.0, h / 2.0)
    M = cv2.getRotationMatrix2D(center, angle, 1.0)
    rotated = cv2.warpAffine(
        img_bgr,
        M,
        (w, h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(255, 255, 255),
    )
    return rotated, round(angle, 2)


def enhance_low_contrast_if_needed(img_bgr: np.ndarray) -> tuple[np.ndarray, bool]:
    """Brightens dim/low-contrast camera photos mildly without over-sharpening clean scans."""
    lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB)
    l_chan, a_chan, b_chan = cv2.split(lab)
    mean_l = float(np.mean(l_chan))
    std_l = float(np.std(l_chan))

    if mean_l < 135.0 or std_l < 38.0:
        clahe = cv2.createCLAHE(clipLimit=1.5, tileGridSize=(8, 8))
        l_eq = clahe.apply(l_chan)
        blended_l = cv2.addWeighted(l_chan, 0.45, l_eq, 0.55, 0)
        merged = cv2.merge((blended_l, a_chan, b_chan))
        enhanced = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)
        return enhanced, True

    return img_bgr, False


def decode_and_preprocess(image_b64: str):
    raw = base64.b64decode(image_b64)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Unable to decode image buffer in rfi_ocr.py")

    orig_h, orig_w = img.shape[:2]
    deskewed, angle_deg = deskew_if_needed(img)

    # Adaptive bicubic resize tuned for scanned/photographed A4 forms (handwritten + tiny printed labels)
    target_w = 1580.0
    if orig_w < 1350:
        scale = min(2.6, target_w / max(1, orig_w))
    elif orig_w > 2400:
        scale = 2400.0 / orig_w
    else:
        scale = 1.0

    if abs(scale - 1.0) > 0.02:
        interp = cv2.INTER_CUBIC if scale > 1.0 else cv2.INTER_AREA
        resized = cv2.resize(deskewed, None, fx=scale, fy=scale, interpolation=interp)
    else:
        resized = deskewed
        scale = 1.0

    enhanced, contrast_applied = enhance_low_contrast_if_needed(resized)
    return enhanced, orig_w, orig_h, scale, angle_deg, contrast_applied


def run_ocr_to_boxes(ocr: RapidOCR, img_bgr: np.ndarray, scale: float):
    result, _ = ocr(img_bgr)
    boxes = []
    conf_sum = 0.0
    for item in (result or []):
        pts, text, conf = item[0], str(item[1] or "").strip(), float(item[2] or 0.0)
        if not text:
            continue
        xs = [float(p[0]) / scale for p in pts]
        ys = [float(p[1]) / scale for p in pts]
        x1, x2 = min(xs), max(xs)
        y1, y2 = min(ys), max(ys)
        boxes.append({
            "x1": round(x1, 1),
            "y1": round(y1, 1),
            "x2": round(x2, 1),
            "y2": round(y2, 1),
            "cx": round((x1 + x2) / 2.0, 1),
            "cy": round((y1 + y2) / 2.0, 1),
            "h": round(max(1.0, y2 - y1), 1),
            "text": text,
            "conf": round(conf, 4),
        })
        conf_sum += conf
    mean_conf = (conf_sum / len(boxes)) if boxes else 0.0
    return boxes, mean_conf


def main():
    ocr = RapidOCR()
    sys.stdout.write(json.dumps({"ready": True, "engine": "RAPIDOCR_PPOCR_V4"}) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            payload = json.loads(line)
            if payload.get("cmd") == "shutdown":
                break
            req_id = payload.get("id")
            img_b64 = payload.get("imageBase64", "")
            scaled_img, orig_w, orig_h, scale, angle_deg, contrast_applied = decode_and_preprocess(img_b64)

            boxes, mean_conf = run_ocr_to_boxes(ocr, scaled_img, scale)
            retry_used = False

            # Multi-pass gentle sharpen + CLAHE retry only if primary pass found too few boxes or low confidence
            if len(boxes) < 6 or mean_conf < 0.55:
                clahe_bgr = cv2.cvtColor(
                    cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8)).apply(
                        cv2.cvtColor(scaled_img, cv2.COLOR_BGR2GRAY)
                    ),
                    cv2.COLOR_GRAY2BGR,
                )
                kernel = np.array([[0, -0.5, 0], [-0.5, 3.0, -0.5], [0, -0.5, 0]], dtype=np.float32)
                sharp = cv2.filter2D(clahe_bgr, -1, kernel)
                retry_boxes, retry_conf = run_ocr_to_boxes(ocr, sharp, scale)
                if len(retry_boxes) > len(boxes) or (len(retry_boxes) == len(boxes) and retry_conf > mean_conf):
                    boxes, mean_conf = retry_boxes, retry_conf
                    retry_used = True

            sys.stdout.write(json.dumps({
                "id": req_id,
                "success": True,
                "engine": "RAPIDOCR_PPOCR_V4",
                "imageWidth": orig_w,
                "imageHeight": orig_h,
                "scaleFactor": round(scale, 3),
                "deskewAngleDeg": angle_deg,
                "contrastEnhanced": contrast_applied,
                "enhancedRetryUsed": retry_used,
                "meanConfidence": round(mean_conf, 4),
                "boxes": boxes,
            }) + "\n")
            sys.stdout.flush()
        except Exception as exc:
            sys.stdout.write(json.dumps({
                "id": req_id,
                "success": False,
                "error": f"{type(exc).__name__}: {exc}",
                "trace": traceback.format_exc(),
            }) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
