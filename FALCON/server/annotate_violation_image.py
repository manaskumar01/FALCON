import argparse
import json

import cv2


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Annotate violation image with unique id")
    parser.add_argument("--image", required=True,
                        help="Path to the image to annotate")
    parser.add_argument("--id", required=True,
                        help="Violation id to draw on the image")
    args = parser.parse_args()

    frame = cv2.imread(args.image)
    if frame is None:
        raise FileNotFoundError(f"Image not found or unreadable: {args.image}")

    label = f"Violation ID: {args.id}"
    overlay_height = 46
    cv2.rectangle(
        frame, (0, 0), (min(frame.shape[1], 320), overlay_height), (0, 0, 0), -1)
    cv2.putText(
        frame,
        label,
        (12, 30),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.9,
        (0, 255, 255),
        2,
        cv2.LINE_AA,
    )
    saved = cv2.imwrite(args.image, frame)
    print(json.dumps({"ok": bool(saved), "image": args.image, "id": args.id}))


if __name__ == "__main__":
    main()
