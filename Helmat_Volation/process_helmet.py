import argparse
import json
import os
from datetime import datetime

import cv2
from ultralytics import YOLO


def ensure_dir(path: str) -> None:
    if not os.path.exists(path):
        os.makedirs(path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Helmet violation detector")
    parser.add_argument("--video", required=True, help="Path to input video")
    parser.add_argument("--output", required=True,
                        help="Path to output root directory")
    parser.add_argument("--model", default="best.pt",
                        help="Path to helmet model")
    parser.add_argument("--conf", type=float, default=0.20,
                        help="Confidence threshold")
    args = parser.parse_args()

    video_path = os.path.abspath(args.video)
    output_root = os.path.abspath(args.output)
    model_path = os.path.abspath(args.model)

    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video not found: {video_path}")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model not found: {model_path}")

    today = datetime.now().strftime("%Y-%m-%d")
    output_dir = os.path.join(output_root, today)
    ensure_dir(output_dir)

    model = YOLO(model_path)
    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video_path}")

    frame_idx = 0
    violation_count = 0
    saved_images = []
    recent_centers = []

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_idx += 1
        results = model(frame, verbose=False)

        for r in results:
            for box in r.boxes:
                conf = float(box.conf[0])
                if conf < args.conf:
                    continue

                cls = int(box.cls[0])
                label = str(model.names[cls]).lower()
                # Accept common no-helmet label variants across custom models.
                no_helmet_tokens = (
                    "no",
                    "without",
                    "nohelmet",
                    "no_helmet",
                    "withouthelmet",
                    "without_helmet",
                    "helmetless",
                )
                normalized_label = label.replace("-", "").replace(" ", "")
                if not any(token in normalized_label for token in no_helmet_tokens):
                    continue

                x1, y1, x2, y2 = map(int, box.xyxy[0])
                cx = int((x1 + x2) / 2)
                cy = int((y1 + y2) / 2)

                # Basic de-duplication so near-identical detections are not re-counted every frame.
                is_new_event = True
                for prev_cx, prev_cy, prev_frame in recent_centers:
                    if (cx - prev_cx) ** 2 + (cy - prev_cy) ** 2 < 45 ** 2 and frame_idx - prev_frame < 15:
                        is_new_event = False
                        break

                if not is_new_event:
                    continue

                recent_centers.append((cx, cy, frame_idx))
                if len(recent_centers) > 200:
                    recent_centers = recent_centers[-200:]

                violation_count += 1
                pad_x = 120
                pad_y = 120
                top = max(0, y1 - pad_y)
                bottom = min(frame.shape[0], y2 + pad_y)
                left = max(0, x1 - pad_x)
                right = min(frame.shape[1], x2 + pad_x)

                # Keep a wider context so the vehicle plate remains visible for OCR-based assignment.
                crop = frame[top:bottom, left:right]
                if crop.size == 0:
                    crop = frame

                file_name = f"helmet_{frame_idx}_{violation_count}.jpg"
                save_path = os.path.join(output_dir, file_name)
                cv2.imwrite(save_path, crop)
                saved_images.append(save_path)

    cap.release()

    print(
        json.dumps(
            {
                "violation_count": violation_count,
                "images": saved_images,
                "output_dir": output_dir,
            }
        )
    )


if __name__ == "__main__":
    main()
