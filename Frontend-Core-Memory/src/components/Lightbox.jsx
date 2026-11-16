import { useEffect } from "react";
import Icon from "./Icon.jsx";
import { imageUrl } from "../lib/api.js";

export default function Lightbox({ images, index, onIndex, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") {
        e.stopPropagation();
        onIndex((index + 1) % images.length);
      } else if (e.key === "ArrowLeft") {
        e.stopPropagation();
        onIndex((index - 1 + images.length) % images.length);
      }
    };
    // Capture, so the app's own shortcuts do not also react.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, images.length, onIndex, onClose]);

  return (
    <div className="lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="Photo">
      <img src={imageUrl(images[index])} alt="" onClick={(e) => e.stopPropagation()} />
      <button className="lightbox-close icon-btn" aria-label="Close" onClick={onClose}>
        <Icon name="x" size={22} />
      </button>
      {images.length > 1 && (
        <>
          <button
            className="lightbox-nav lightbox-prev icon-btn"
            aria-label="Previous photo"
            onClick={(e) => {
              e.stopPropagation();
              onIndex((index - 1 + images.length) % images.length);
            }}
          >
            <Icon name="chevronLeft" size={26} />
          </button>
          <button
            className="lightbox-nav lightbox-next icon-btn"
            aria-label="Next photo"
            onClick={(e) => {
              e.stopPropagation();
              onIndex((index + 1) % images.length);
            }}
          >
            <Icon name="chevronRight" size={26} />
          </button>
          <span className="lightbox-count">
            {index + 1} / {images.length}
          </span>
        </>
      )}
    </div>
  );
}
