import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconX } from '../icons';
import { LOGO_SIZE } from '../../utils/clientLogo';

const HANDLES = ['nw', 'ne', 'sw', 'se', 'w', 'e'];

/**
 * Par-dessus le document : le « x » du texte choisi, ou le cadre du logo avec ses poignées.
 * Le cadre suit l'élément choisi et n'entre jamais dans le PDF.
 */
export default function ReportSelection({ stageRef, paperRef, selected, label, logoSize, onLogoSize, onRemove }) {
  const [box, setBox] = useState(null);
  const drag = useRef(null);
  const isLogo = selected === 'logo';

  function measure() {
    const stage = stageRef.current;
    const paper = paperRef.current;
    if (!stage || !paper) return;
    const target = isLogo
      ? paper.querySelector('.cr-head .cr-logo > *')
      : selected.startsWith('text:') && paper.querySelector(`[data-pick="${CSS.escape(selected)}"]`);
    if (!target) {
      setBox(null);
      return;
    }
    const outer = stage.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    // Le zoom de l'application agrandit les mesures à l'écran, pas les pixels de la page.
    const zoom = outer.width / stage.offsetWidth || 1;
    const next = {
      left: (rect.left - outer.left) / zoom,
      top: (rect.top - outer.top) / zoom,
      width: rect.width / zoom,
      height: rect.height / zoom,
      stage: stage.offsetWidth,
    };
    setBox((old) => (old && Object.keys(next).every((k) => Math.abs(old[k] - next[k]) < 0.5) ? old : next));
  }

  // Après chaque changement du rapport (texte, taille, couleur…), le cadre se replace.
  useLayoutEffect(measure);
  useEffect(() => {
    const paper = paperRef.current;
    if (!paper) return undefined;
    const observer = new ResizeObserver(() => measureRef.current());
    observer.observe(paper);
    const onChange = () => measureRef.current();
    paper.addEventListener('input', onChange);
    // Un logo qui vient d'être choisi n'a sa taille qu'une fois chargé.
    paper.addEventListener('load', onChange, true);
    return () => {
      observer.disconnect();
      paper.removeEventListener('input', onChange);
      paper.removeEventListener('load', onChange, true);
    };
  }, [paperRef]);
  const measureRef = useRef(measure);
  measureRef.current = measure;

  function startDrag(e, handle) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    drag.current = { handle, size: logoSize, centerX: rect.left + rect.width / 2, top: rect.top, half: rect.width / 2, height: rect.height };
  }

  function moveDrag(e) {
    const d = drag.current;
    if (!d) return;
    // Le logo est centré et grandit vers le bas : la poignée reste sous le doigt, les proportions sont gardées.
    const byX = Math.abs(e.clientX - d.centerX) / d.half;
    const byY = d.handle[0] === 's' ? (e.clientY - d.top) / d.height : byX;
    const ratio = Math.abs(byY - 1) > Math.abs(byX - 1) ? byY : byX;
    onLogoSize(Math.round(Math.min(LOGO_SIZE.max, Math.max(LOGO_SIZE.min, d.size * ratio))));
  }

  if (!box) return null;
  const x = (
    <button
      type="button"
      className="cr-x cr-x--float"
      style={{ left: Math.max(0, Math.min(box.left + box.width - 6, box.stage - 30)), top: Math.max(0, box.top - 26) }}
      aria-label={`Retirer du rapport : ${label}`}
      title={`Retirer du rapport : ${label}`}
      onClick={onRemove}
    >
      <IconX />
    </button>
  );
  if (!isLogo) return x;
  return (
    <>
      <div className="cr-frame" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} aria-hidden="true">
        {HANDLES.map((handle) => (
          <span
            key={handle}
            className={`cr-handle cr-handle--${handle}`}
            onPointerDown={(e) => startDrag(e, handle)}
            onPointerMove={moveDrag}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          />
        ))}
      </div>
      {x}
    </>
  );
}
