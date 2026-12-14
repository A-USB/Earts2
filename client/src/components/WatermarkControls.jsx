import { useEffect, useState } from 'react';
import { Stamp } from 'lucide-react';
import {
  MAX_TEXT_LENGTH, STYLES, defaultWatermarkText, isAnimated,
  loadWatermarkSettings, previewWatermark, saveWatermarkSettings,
} from '../utils/watermark';
import './WatermarkControls.css';

/** Keeps the artist's watermark choices (remembered on this device) and works out the text to stamp. */
export function useWatermarkSettings(user) {
  const [saved, setSaved] = useState(() => loadWatermarkSettings());
  const update = (patch) => setSaved(previous => {
    const next = { ...previous, ...patch };
    saveWatermarkSettings(next);
    return next;
  });
  const text = (saved.text || '').trim() || defaultWatermarkText(user);
  return { enabled: saved.enabled, rawText: saved.text, style: saved.style, opacity: saved.opacity, update, settings: { text, style: saved.style, opacity: saved.opacity } };
}

/**
 * Switch, options and a live preview. `source` is the picked image (data URL).
 * The watermark itself is drawn when the artwork is published (see applyWatermark).
 */
export default function WatermarkControls({ source, watermark }) {
  const [preview, setPreview] = useState('');
  const [previewError, setPreviewError] = useState('');
  const animated = isAnimated(source);
  const active = watermark.enabled && !animated;
  const { text, style, opacity } = watermark.settings;

  useEffect(() => {
    if (!active || !source) { setPreview(''); setPreviewError(''); return undefined; }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewWatermark(source, { text, style, opacity })
        .then(url => { if (!cancelled) { setPreview(url); setPreviewError(''); } })
        .catch(err => { if (!cancelled) setPreviewError(err.message || 'Preview unavailable.'); });
    }, 150);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [active, source, text, style, opacity]);

  return (
    <div className="wm">
      <label className="wm-toggle">
        <input type="checkbox" checked={watermark.enabled} onChange={e => watermark.update({ enabled: e.target.checked })} aria-describedby="wm-help" />
        <span>
          <strong><Stamp size={15} aria-hidden="true" /> Add a watermark</strong>
          <small id="wm-help">Puts your name on the picture so copies can be traced back to you.</small>
        </span>
      </label>

      {watermark.enabled && (
        animated ? (
          <p className="wm-note" role="note">Animated GIFs can’t be watermarked without flattening the animation, so this image will be posted as it is.</p>
        ) : (
          <div className="wm-body">
            <div className="wm-field">
              <label htmlFor="wm-text">Watermark text</label>
              <input id="wm-text" type="text" value={watermark.rawText} maxLength={MAX_TEXT_LENGTH} placeholder={text}
                onChange={e => watermark.update({ text: e.target.value })} />
            </div>

            <div className="wm-row">
              <div className="wm-field">
                <span className="wm-label" id="wm-style-label">Placement</span>
                <div className="wm-chips" role="radiogroup" aria-labelledby="wm-style-label">
                  {STYLES.map(item => (
                    <button key={item.id} type="button" role="radio" aria-checked={style === item.id}
                      className={`wm-chip${style === item.id ? ' active' : ''}`} onClick={() => watermark.update({ style: item.id })}>
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="wm-field wm-opacity">
                <label htmlFor="wm-opacity">Strength: {Math.round(opacity * 100)}%</label>
                <input id="wm-opacity" type="range" min="0.2" max="0.9" step="0.05" value={opacity}
                  onChange={e => watermark.update({ opacity: Number(e.target.value) })} />
              </div>
            </div>

            {previewError ? (
              <p className="wm-error" role="alert">{previewError}</p>
            ) : preview ? (
              <figure className="wm-preview">
                <img src={preview} alt="Preview of your artwork with the watermark" />
                <figcaption>Preview</figcaption>
              </figure>
            ) : null}

            <p className="wm-note">Added when you publish and kept as part of the picture, so keep your original file. A watermark discourages casual copying, but it can’t stop someone determined.</p>
          </div>
        )
      )}
    </div>
  );
}
