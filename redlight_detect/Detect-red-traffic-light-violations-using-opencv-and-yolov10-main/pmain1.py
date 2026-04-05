import cv2
from ultralytics import YOLO
import pandas as pd
import cvzone
import numpy as np
from test1 import process_frame
import os
from tracker import *
from datetime import datetime

# Resolve paths relative to this script so running from any CWD works
BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Model and input/output files (use absolute paths)
model_path = os.path.join(BASE_DIR, "yolov10s.pt")
video_path = os.path.join(BASE_DIR, 'tr.mp4')
output_video_path = os.path.join(BASE_DIR, 'output_video.avi')

model = YOLO(model_path)

cap = cv2.VideoCapture(video_path)

# Define the codec and create VideoWriter object
fourcc = cv2.VideoWriter_fourcc(*'XVID')
output_video = cv2.VideoWriter(output_video_path, fourcc, 20.0, (1020, 600))

with open(os.path.join(BASE_DIR, "coco.txt"), "r") as my_file:
    data = my_file.read()
class_list = data.split("\n")

tracker = Tracker()

area = [(324, 313), (283, 374), (854, 392), (864, 322)]

# Create directory for today's date - use shorter path
today_date = datetime.now().strftime('%Y-%m-%d')
output_dir = os.path.join(BASE_DIR, 'output', today_date)

if not os.path.exists(output_dir):
    os.makedirs(output_dir)

list1 = []
while True:
    ret, frame = cap.read()

    if not ret:
        break

    frame = cv2.resize(frame, (1020, 600))
    processed_frame, detected_label = process_frame(frame)
    print(detected_label)

    results = model(frame)

    a = results[0].boxes.data.cpu().numpy()

    px = pd.DataFrame(a).astype("float")

    detections = []
    classes_per_box = []
    for index, row in px.iterrows():
        x1 = int(row[0])
        y1 = int(row[1])
        x2 = int(row[2])
        y2 = int(row[3])

        # width and height expected by Tracker
        w = x2 - x1
        h = y2 - y1

        d = int(row[5])
        c = class_list[d] if d < len(class_list) else str(d)
        detections.append([x1, y1, w, h])
        classes_per_box.append(c)

    # Build centers for detections so we can match tracked boxes back to classes
    detection_centers = []
    for det in detections:
        dx, dy, dw, dh = det
        detection_centers.append((int(dx + dw / 2), int(dy + dh / 2)))

    bbox_idx = tracker.update(detections)

    for bbox in bbox_idx:
        x3, y3, w, h, id = bbox

        cx = int(x3 + w / 2)
        cy = int(y3 + h / 2)

        cv2.circle(frame, (cx, cy), 4, (255, 0, 0), -1)
        result = cv2.pointPolygonTest(np.array(area, np.int32), ((cx, cy)), False)

        if result >= 0:
            # Find the nearest detection to this tracked bbox to obtain its class
            best_idx = None
            best_dist = None
            for j, (dcx, dcy) in enumerate(detection_centers):
                dist = (cx - dcx) ** 2 + (cy - dcy) ** 2
                if best_dist is None or dist < best_dist:
                    best_dist = dist
                    best_idx = j
            c = classes_per_box[best_idx] if best_idx is not None and best_idx < len(classes_per_box) else 'unknown'
            # treat common vehicle classes as violations
            vehicle_classes = {"car", "truck", "bus", "motorcycle", "motorbike"}
            if c in vehicle_classes and detected_label == "RED":
                cvzone.putTextRect(frame, f'{id}', (x3, y3), 1, 1)
                cv2.rectangle(frame, (x3, y3), (x3 + w, y3 + h), (0, 0, 255), 2)

                # Save the image with red label
                timestamp = datetime.now().strftime('%H-%M-%S')
                image_filename = f"{timestamp}.jpg"
                output_path = os.path.join(output_dir, image_filename)
                if list1.count(id) == 0:
                    list1.append(id)
                    cv2.imwrite(output_path, frame)
            else:
                cvzone.putTextRect(frame, f'{id}', (x3, y3), 1, 1)
                cv2.rectangle(frame, (x3, y3), (x3 + w, y3 + h), (0, 255, 0), 2)
                
    cv2.polylines(frame, [np.array(area, np.int32)], True, (0, 255, 0), 2)
    
    # Write the processed frame to the output video
    output_video.write(frame)
    
    cv2.imshow("RGB", frame)
    
    # Break the loop if 'q' is pressed
    if cv2.waitKey(1) & 0xFF == ord('q'):
        break

cap.release()
output_video.release()  # Release the VideoWriter object
cv2.destroyAllWindows()
