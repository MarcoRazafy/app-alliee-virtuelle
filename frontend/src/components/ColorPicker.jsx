import { useEffect, useRef, useState } from 'react';
import { IconEyedropper } from './icons';
import { hexToHsv, hsvToHex, normalizeHex } from '../utils/color';
import '../styles/color-picker.css';

const clamp01 = (n) => Math.min(1, Math.max(0, n));

/** Panneau : carré de nuances, bande arc-en-ciel, code de la couleur et pipette. */
function ColorPanel({ value, onChange, swatches, label }) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  const areaRef = useRef(null);
  const hueRef = useRef(null);

  useEffect(() => {
    // La teinte est gardée pour le gris, le noir et le blanc, qui n'en ont pas.
    setHsv((old) => {
      if (hsvToHex(old) === value) return old;
      const next = hexToHsv(value);
      return next.s === 0 || next.v === 0 ? { ...next, h: old.h } : next;
    });
    setDraft(value);
    setInvalid(false);
  }, [value]);

  function update(patch) {
    const next = { ...hsv, ...patch };
    setHsv(next);
    const hex = hsvToHex(next);
    if (hex !== value) onChange(hex);
  }

  const fromPointer = (ref, apply) => ({
    onPointerDown: (e) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      apply(position(e, ref.current));
    },
    onPointerMove: (e) => e.currentTarget.hasPointerCapture(e.pointerId) && apply(position(e, ref.current)),
  });
  function position(e, el) {
    const r = el.getBoundingClientRect();
    return { x: clamp01((e.clientX - r.left) / r.width), y: clamp01((e.clientY - r.top) / r.height) };
  }

  function areaKeys(e) {
    const step = e.shiftKey ? 0.1 : 0.02;
    const move = {
      ArrowLeft: { s: clamp01(hsv.s - step) },
      ArrowRight: { s: clamp01(hsv.s + step) },
      ArrowUp: { v: clamp01(hsv.v + step) },
      ArrowDown: { v: clamp01(hsv.v - step) },
    }[e.key];
    if (!move) return;
    e.preventDefault();
    update(move);
  }
  function hueKeys(e) {
    const step = e.shiftKey ? 15 : 3;
    const delta = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step }[e.key];
    if (!delta) return;
    e.preventDefault();
    update({ h: Math.min(359, Math.max(0, hsv.h + delta)) });
  }

  async function pickOnScreen() {
    try {
      const { sRGBHex } = await new window.EyeDropper().open();
      const hex = normalizeHex(sRGBHex);
      if (hex) onChange(hex);
    } catch {
      // L'admin a fermé la pipette sans choisir.
    }
  }

  return (
    <>
      <div
        ref={areaRef}
        className="cp-area"
        style={{ '--cp-hue': `hsl(${hsv.h} 100% 50%)` }}
        role="slider"
        tabIndex={0}
        aria-label={`${label} : nuance`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`Saturation ${Math.round(hsv.s * 100)} %, luminosité ${Math.round(hsv.v * 100)} %`}
        onKeyDown={areaKeys}
        {...fromPointer(areaRef, ({ x, y }) => update({ s: x, v: 1 - y }))}
      >
        <span className="cp-dot" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }} />
      </div>
      <div
        ref={hueRef}
        className="cp-hue"
        role="slider"
        tabIndex={0}
        aria-label={`${label} : teinte`}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(hsv.h)}
        onKeyDown={hueKeys}
        {...fromPointer(hueRef, ({ x }) => update({ h: x * 359 }))}
      >
        <span className="cp-dot" style={{ left: `${(hsv.h / 359) * 100}%`, background: `hsl(${hsv.h} 100% 50%)` }} />
      </div>
      <div className="cp-row">
        <span className={`cp-code${invalid ? ' cp-code--invalid' : ''}`}>
          <i style={{ background: value }} aria-hidden="true" />
          <input
            type="text"
            value={draft}
            maxLength={7}
            spellCheck={false}
            aria-label={`${label} : code`}
            aria-invalid={invalid}
            onChange={(e) => {
              setDraft(e.target.value);
              const hex = normalizeHex(e.target.value);
              setInvalid(!hex);
              // « #abc » attend d'être fini : seul un code complet s'applique pendant la saisie.
              if (hex && e.target.value.replace('#', '').length === 6) onChange(hex);
            }}
            onBlur={() => {
              const hex = normalizeHex(draft);
              if (hex && hex !== value) onChange(hex);
              setDraft(hex || value);
              setInvalid(false);
            }}
          />
        </span>
        {'EyeDropper' in window && (
          <button type="button" className="cp-eye" onClick={pickOnScreen} aria-label="Prendre une couleur sur l’écran" title="Prendre une couleur sur l’écran">
            <IconEyedropper />
          </button>
        )}
      </div>
      {swatches.length > 0 && (
        <div className="cp-swatches" role="group" aria-label="Couleurs du rapport">
          {swatches.map((hex) => (
            <button
              key={hex}
              type="button"
              style={{ background: hex }}
              aria-label={`Couleur ${hex}`}
              title={hex}
              aria-pressed={hex === value}
              onClick={() => onChange(hex)}
            />
          ))}
        </div>
      )}
    </>
  );
}

/** Bouton de couleur qui ouvre le sélecteur juste en dessous. */
export default function ColorPicker({ label, value, onChange, swatches = [], showLabel = true }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const panelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [open]);

  // Près du bord droit, le panneau se décale pour rester entier à l'écran.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    panel.style.left = '0px';
    const r = panel.getBoundingClientRect();
    const zoom = r.width / panel.offsetWidth || 1;
    const over = r.right - (window.innerWidth - 20);
    if (over > 0) panel.style.left = `${-over / zoom}px`;
  }, [open]);

  return (
    <div
      className="cp"
      ref={rootRef}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        e.nativeEvent.stopImmediatePropagation();
        setOpen(false);
        rootRef.current.querySelector('.cp-open').focus();
      }}
    >
      <button
        type="button"
        className="cp-open"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${label} : ${value}`}
        title={label}
        onClick={() => setOpen((o) => !o)}
      >
        <i style={{ background: value }} aria-hidden="true" />
        {showLabel && <span>{label}</span>}
      </button>
      {open && (
        <div className="cp-panel" ref={panelRef} role="dialog" aria-label={label}>
          <ColorPanel value={value} onChange={onChange} swatches={swatches} label={label} />
        </div>
      )}
    </div>
  );
}
