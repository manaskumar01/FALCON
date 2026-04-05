import cv2
import numpy as np


def process_frame(frame, roi=None):
    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)

    frame_h, frame_w = frame.shape[:2]
    if roi is None:
        # Default to top-right zone where the traffic signal is expected.
        x1 = int(frame_w * 0.72)
        y1 = int(frame_h * 0.02)
        x2 = frame_w
        y2 = int(frame_h * 0.38)
    else:
        x1, y1, x2, y2 = roi

    x1 = max(0, min(x1, frame_w - 1))
    x2 = max(x1 + 1, min(x2, frame_w))
    y1 = max(0, min(y1, frame_h - 1))
    y2 = max(y1 + 1, min(y2, frame_h))

    hsv_roi = hsv[y1:y2, x1:x2]

    # Robust HSV bands for bright traffic lights.
    green_lower = np.array([35, 80, 120], dtype=np.uint8)
    green_upper = np.array([95, 255, 255], dtype=np.uint8)

    red1_lower = np.array([0, 90, 120], dtype=np.uint8)
    red1_upper = np.array([12, 255, 255], dtype=np.uint8)
    red2_lower = np.array([160, 90, 120], dtype=np.uint8)
    red2_upper = np.array([179, 255, 255], dtype=np.uint8)

    mask_green = cv2.inRange(hsv_roi, green_lower, green_upper)
    mask_red = cv2.bitwise_or(
        cv2.inRange(hsv_roi, red1_lower, red1_upper),
        cv2.inRange(hsv_roi, red2_lower, red2_upper),
    )

    kernel = np.ones((3, 3), np.uint8)
    mask_green = cv2.morphologyEx(mask_green, cv2.MORPH_OPEN, kernel)
    mask_red = cv2.morphologyEx(mask_red, cv2.MORPH_OPEN, kernel)

    green_pixels = int(cv2.countNonZero(mask_green))
    red_pixels = int(cv2.countNonZero(mask_red))

    min_pixels = 40
    detected_label = None
    if red_pixels >= min_pixels and red_pixels > green_pixels:
        detected_label = "RED"
    elif green_pixels >= min_pixels and green_pixels > red_pixels:
        detected_label = "GREEN"

    # Draw ROI for debugging and quick calibration.
    cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 200, 0), 2)
    if detected_label is not None:
        color = (0, 0, 255) if detected_label == "RED" else (0, 255, 0)
        cv2.putText(
            frame,
            detected_label,
            (x1 + 5, y1 + 22),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            color,
            2,
        )

    return frame, detected_label
