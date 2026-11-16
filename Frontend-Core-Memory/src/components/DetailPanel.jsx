import { useState } from "react";
import Icon from "./Icon.jsx";
import Shape from "./Shape.jsx";
import Lightbox from "./Lightbox.jsx";
import Markdown from "../lib/Markdown.jsx";
import { imageUrl } from "../lib/api.js";
import { ageAt, formatAge, formatDay, formatDuration, formatEntryDate, parseDay } from "../lib/dates.js";

/** Read view of one memory, shown beside the timeline. */
export default function DetailPanel({ entry, birthDate, onClose, onEdit, onDelete, onStep, onShowOnTimeline, onFilter }) {
  const [lightbox, setLightbox] = useState(null);
  const age = ageAt(parseDay(birthDate), entry.start);

  return (
    <>
      <div className="panel-head">
        <span className="type-pill" style={{ "--c": entry.color }}>
          <Shape shape={entry.isSpan ? "square" : entry.type.shape} color={entry.color} size={13} outline={false} />
          {entry.type.name}
        </span>
        <div className="panel-head-actions">
          <button className="icon-btn" onClick={() => onStep(-1)} title="Previous memory  (Shift ←)" aria-label="Previous memory">
            <Icon name="chevronLeft" />
          </button>
          <button className="icon-btn" onClick={() => onStep(1)} title="Next memory  (Shift →)" aria-label="Next memory">
            <Icon name="chevronRight" />
          </button>
          <button className="icon-btn" onClick={onClose} title="Close  (Esc)" aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
      </div>

      <div className="panel-body">
        {entry.images.length > 0 && (
          <div className="gallery">
            <button className="gallery-main" onClick={() => setLightbox(0)} aria-label="Open photo">
              <img src={imageUrl(entry.images[0])} alt="" />
            </button>
            {entry.images.length > 1 && (
              <div className="gallery-strip">
                {entry.images.slice(1).map((file, i) => (
                  <button key={file} onClick={() => setLightbox(i + 1)} aria-label={`Open photo ${i + 2}`}>
                    <img src={imageUrl(file)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <h2 className="memory-title">{entry.title}</h2>

        <dl className="facts">
          <div>
            <dt>
              <Icon name="calendar" size={15} />
            </dt>
            <dd>
              {formatEntryDate(entry, { long: true })}
              {entry.isSpan && <small>{formatDuration(entry.start, entry.end)}{entry.ongoing ? " so far" : ""}</small>}
              {!entry.isSpan && entry.datePrecision !== "day" && <small>approximate date</small>}
            </dd>
          </div>
          {age && (
            <div>
              <dt>
                <Icon name="cake" size={15} />
              </dt>
              <dd>You were {formatAge(age)}</dd>
            </div>
          )}
          {entry.place && (
            <div>
              <dt>
                <Icon name="pin" size={15} />
              </dt>
              <dd>{entry.place}</dd>
            </div>
          )}
          {entry.people.length > 0 && (
            <div>
              <dt>
                <Icon name="user" size={15} />
              </dt>
              <dd className="tag-row">
                {entry.people.map((p) => (
                  <button key={p} className="tag" onClick={() => onFilter("people", p)} title={`Filter by ${p}`}>
                    {p}
                  </button>
                ))}
              </dd>
            </div>
          )}
          {entry.tags.length > 0 && (
            <div>
              <dt>
                <Icon name="tag" size={15} />
              </dt>
              <dd className="tag-row">
                {entry.tags.map((t) => (
                  <button key={t} className="tag" onClick={() => onFilter("tags", t)} title={`Filter by #${t}`}>
                    #{t}
                  </button>
                ))}
              </dd>
            </div>
          )}
        </dl>

        {entry.description ? (
          <Markdown text={entry.description} />
        ) : (
          <button className="empty-note" onClick={onEdit}>
            Nothing written yet. Add what you remember…
          </button>
        )}

        <p className="panel-meta">
          Added {formatDay(entry.createdAt)}
          {entry.updatedAt !== entry.createdAt && ` · edited ${formatDay(entry.updatedAt)}`}
        </p>
      </div>

      <div className="panel-foot">
        <button className="btn btn-primary" onClick={onEdit} title="Edit  (E)">
          <Icon name="edit" size={16} />
          Edit
        </button>
        {onShowOnTimeline && (
          <button className="btn" onClick={onShowOnTimeline}>
            <Icon name="timeline" size={16} />
            Show on timeline
          </button>
        )}
        <span className="grow" />
        <button className="btn btn-danger-ghost" onClick={onDelete} title="Delete  (Del) — can be undone">
          <Icon name="trash" size={16} />
          Delete
        </button>
      </div>

      {lightbox !== null && <Lightbox images={entry.images} index={lightbox} onIndex={setLightbox} onClose={() => setLightbox(null)} />}
    </>
  );
}
