import argparse
import json
import os
from datetime import datetime

import cv2
import numpy as np
import pandas as pd
from ultralytics import YOLO

from test1 import process_frame
from tracker import Tracker


def ensure_dir(path: str) -> None:
    if not os.path.exists(path):
        os.makedirs(path)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Red-light violation detector")
    parser.add_argument("--video", required=True, help="Path to input video")
    parser.add_argument("--output", required=True,
                        help="Path to output root directory")
    parser.add_argument("--model", default="yolov10s.pt",
                        help="Path to YOLO model")
    args = parser.parse_args()

    base_dir = os.path.dirname(os.path.abspath(__file__))
    video_path = os.path.abspath(args.video)
    model_path = os.path.abspath(args.model)
    output_root = os.path.abspath(args.output)
    coco_path = os.path.join(base_dir, "coco.txt")

    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video not found: {video_path}")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model not found: {model_path}")
    if not os.path.exists(coco_path):
        raise FileNotFoundError(f"Class file not found: {coco_path}")

    today_date = datetime.now().strftime("%Y-%m-%d")
    output_dir = os.path.join(output_root, today_date)
    ensure_dir(output_dir)

    with open(coco_path, "r", encoding="utf-8") as class_file:
        class_list = class_file.read().split("\n")

    model = YOLO(model_path)
    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video_path}")

    tracker = Tracker()
    area = None
    violated_ids = set()
    saved_images = []
    # Track lane entry so violation is counted only when a vehicle enters on red.
    lane_state = {}
    entry_movement_threshold_px = 5
    last_signal_label = None
    frame_idx = 0
    signal_check_interval = 2

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_idx += 1

        frame = cv2.resize(frame, (1020, 600))
        frame_h, frame_w = frame.shape[:2]
        if area is None:
            # Dynamic region for different camera angles (middle roadway band).
            area = [
                (int(frame_w * 0.18), int(frame_h * 0.45)),
                (int(frame_w * 0.10), int(frame_h * 0.75)),
                (int(frame_w * 0.90), int(frame_h * 0.75)),
                (int(frame_w * 0.82), int(frame_h * 0.45)),
            ]

        signal_roi = (
            int(frame_w * 0.72),
            int(frame_h * 0.02),
            int(frame_w * 1.00),
            int(frame_h * 0.38),
        )

        detected_label = None
        if frame_idx % signal_check_interval == 0:
            _, detected_label = process_frame(frame, roi=signal_roi)
            if detected_label in {"RED", "GREEN"}:
                last_signal_label = detected_label

        effective_signal = detected_label or last_signal_label
        if effective_signal is None:
            # Fallback for videos where traffic light color extraction fails.
            effective_signal = "RED"
        results = model(frame, verbose=False)

        a = results[0].boxes.data.cpu().numpy()
        px = pd.DataFrame(a).astype("float")

        detections = []
        classes_per_box = []

        for _, row in px.iterrows():
            x1 = int(row[0])
            y1 = int(row[1])
            x2 = int(row[2])
            y2 = int(row[3])
            w = x2 - x1
            h = y2 - y1
            d = int(row[5])
            c = class_list[d] if d < len(class_list) else str(d)
            detections.append([x1, y1, w, h])
            classes_per_box.append(c)

        detection_centers = []
        for dx, dy, dw, dh in detections:
            detection_centers.append((int(dx + dw / 2), int(dy + dh / 2)))

        bbox_idx = tracker.update(detections)
        active_ids = set()

        for bbox in bbox_idx:
            x3, y3, w, h, obj_id = bbox
            active_ids.add(obj_id)
            cx = int(x3 + w / 2)
            cy = int(y3 + h / 2)
            is_in_lane = cv2.pointPolygonTest(
                np.array(area, np.int32), (cx, cy), False) >= 0

            best_idx = None
            best_dist = None
            for j, (dcx, dcy) in enumerate(detection_centers):
                dist = (cx - dcx) ** 2 + (cy - dcy) ** 2
                if best_dist is None or dist < best_dist:
                    best_dist = dist
                    best_idx = j

            c = classes_per_box[best_idx] if best_idx is not None and best_idx < len(
                classes_per_box) else "unknown"
            vehicle_classes = {"car", "truck",
                               "bus", "motorcycle", "motorbike"}

            if c not in vehicle_classes:
                lane_state.pop(obj_id, None)
                continue

            state = lane_state.get(
                obj_id,
                {
                    "was_in_lane": False,
                    "last_center": (cx, cy),
                },
            )

            if not is_in_lane:
                state["was_in_lane"] = False
                state["last_center"] = (cx, cy)
                lane_state[obj_id] = state
                continue

            # If signal is unknown for a frame, keep using the last known state.
            # This avoids missing violations when the light is briefly occluded.
            if effective_signal != "RED":
                state["was_in_lane"] = True
                state["last_center"] = (cx, cy)
                lane_state[obj_id] = state
                continue

            entered_on_red = not state["was_in_lane"]
            last_x, last_y = state["last_center"]
            frame_displacement = float(np.hypot(cx - last_x, cy - last_y))

            if entered_on_red and frame_displacement >= entry_movement_threshold_px and obj_id not in violated_ids:
                violated_ids.add(obj_id)
                timestamp = datetime.now().strftime("%H-%M-%S-%f")
                image_filename = f"red_{timestamp}_{obj_id}.jpg"
                output_path = os.path.join(output_dir, image_filename)

                # Save full-frame evidence so red-light ROI and violating vehicle are visible together.
                evidence_frame = frame.copy()
                sx1, sy1, sx2, sy2 = signal_roi
                cv2.rectangle(evidence_frame, (sx1, sy1),
                              (sx2, sy2), (0, 0, 255), 2)
                cv2.putText(
                    evidence_frame,
                    "SIGNAL: RED",
                    (sx1 + 6, max(22, sy1 + 24)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.7,
                    (0, 0, 255),
                    2,
                )

                cv2.polylines(
                    evidence_frame,
                    [np.array(area, np.int32)],
                    isClosed=True,
                    color=(255, 255, 0),
                    thickness=2,
                )

                cv2.rectangle(evidence_frame, (x3, y3),
                              (x3 + w, y3 + h), (0, 255, 255), 2)
                cv2.putText(
                    evidence_frame,
                    f"VIOLATION ID {obj_id}",
                    (x3, max(20, y3 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.65,
                    (0, 255, 255),
                    2,
                )

                cv2.imwrite(output_path, evidence_frame)
                saved_images.append(output_path)

            state["was_in_lane"] = True
            state["last_center"] = (cx, cy)
            lane_state[obj_id] = state

        # Remove IDs not active in current frame so stale tracks do not leak state.
        stale_ids = [
            track_id for track_id in lane_state if track_id not in active_ids]
        for track_id in stale_ids:
            lane_state.pop(track_id, None)

    cap.release()

    print(
        json.dumps(
            {
                "violation_count": len(violated_ids),
                "images": saved_images,
                "output_dir": output_dir,
            }
        )
    )


if __name__ == "__main__":
    main()
