import cv2
from ultralytics import YOLO

# ======================
# SETTINGS
# ======================

SOURCE = "Helet_Video.mp4"   # video file OR 0 for webcam
MODEL_PATH = "best.pt"       # your model file

# ======================
# LOAD MODEL
# ======================

model = YOLO(MODEL_PATH)

# Print class names once (for debugging)
print("Model Classes:", model.names)

# ======================
# START VIDEO
# ======================

cap = cv2.VideoCapture(SOURCE)

if not cap.isOpened():
    print("Error opening video")
    exit()

# ======================
# DETECTION LOOP
# ======================

while True:
    ret, frame = cap.read()
    if not ret:
        break

    results = model(frame)

    for r in results:
        for box in r.boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            conf = float(box.conf[0])
            cls = int(box.cls[0])

            label = model.names[cls]
            label_lower = label.lower()

            print(label)  # debug (optional)

            # ======================
            # COLOR LOGIC (FINAL FIX)
            # ======================
            if "no" in label_lower or "without" in label_lower:
                color = (0, 0, 255)  # 🔴 RED → No Helmet
            elif "helmet" in label_lower:
                color = (0, 255, 0)  # 🟢 GREEN → Helmet
            else:
                color = (255, 255, 0)  # 🟡 OTHER

            text = f"{label} {conf:.2f}"

            # Draw bounding box
            cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)

            # Put label text
            cv2.putText(frame, text, (x1, y1 - 10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)

    cv2.imshow("Helmet Detection", frame)

    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
cv2.destroyAllWindows()