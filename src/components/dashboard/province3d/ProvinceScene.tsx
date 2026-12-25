// The 3D province with its names and pop-ups. The drawing is in
// lib/province3d/scene.ts, fetched only here; this component feeds it, keeps
// the names over it and turns pointing into a choice. Whether to show it at all
// is decided by useScene3d().
'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import type { MapMode } from '@/config/map-palette';
import type { MapLayer } from '@/config/province-map';
import { HospitalMapTooltip } from '@/components/dashboard/HospitalMapTooltip';
import { KioskMapTooltip } from '@/components/dashboard/KioskMapTooltip';
import { useAreaShapes } from '@/hooks/useAreaShapes';
import { placeHospitals, type Coord } from '@/lib/hospital-places';
import { hospitalColor } from '@/lib/map-pin';
import { labelPoint } from '@/lib/province3d/geometry';
import type { ProvinceScene as Scene, SceneData, SceneTarget } from '@/lib/province3d/scene';
import { placeLabels } from '@/lib/province3d/scene-model';
import { markScene3dFailed } from '@/lib/province3d/support';
import { sceneTheme } from '@/lib/province3d/theme';
import { cn } from '@/lib/utils';
import type { DashboardHospital, PregnancyMapArea, ReferralRoute } from '@/types/api';
import { AreaTooltip } from './AreaTooltip';

export interface ProvinceSceneProps {
  provinceCode: string;
  layer: MapLayer;
  hospitals: DashboardHospital[];
  routes: ReferralRoute[];
  /** null = not read yet, which is not the same as nobody living there. */
  areas: PregnancyMapArea[] | null;
  mode?: MapMode;
  /** Hospital code or sub-district code, by layer. */
  selected?: string | null;
  onSelect: (target: SceneTarget) => void;
  /** Wheel zoom, panning and the view buttons. Off where the page scrolls. */
  zoomable?: boolean;
  /** Slow movement of its own, for the wall display. */
  drifting?: boolean;
}

interface Label {
  target: SceneTarget;
  name: string;
  count: number;
  /** Risk colour of a hospital. */
  dot?: string;
}

/** More names than this and the busiest places no longer stand out. */
const NAMED_AREAS = 24;
/** A hidden name needs this much more room to come back, so none flickers. */
const LABEL_SLACK_PX = 10;
const CLICK_SLOP_PX = 5;
const TOOLTIP_WIDTH_PX = 290;
const TOOLTIP_HEIGHT_PX = 210;

const labelKey = ({ kind, id }: SceneTarget) => `${kind}-${id}`;
const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

export function ProvinceScene({
  provinceCode,
  layer,
  hospitals,
  routes,
  areas,
  mode = 'light',
  selected = null,
  onSelect,
  zoomable = false,
  drifting = false,
}: ProvinceSceneProps) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labelNodes = useRef(new Map<string, HTMLButtonElement>());
  const press = useRef<{ x: number; y: number } | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [hover, setHover] = useState<{ target: SceneTarget; x: number; y: number } | null>(null);
  const { shapes, failed } = useAreaShapes(provinceCode);
  const homes = layer === 'homes';

  const districts = useMemo(() => {
    const centres: Record<string, Coord> = {};
    for (const feature of shapes?.amphoe.features ?? []) {
      const [lon, lat] = labelPoint(feature);
      centres[feature.properties.code] = { lat, lon };
    }
    return centres;
  }, [shapes]);
  const placed = useMemo(() => placeHospitals(hospitals, districts).placed, [hospitals, districts]);

  const data = useMemo<SceneData>(
    () => ({
      layer,
      hospitals: placed.map(({ hospital, coord }) => ({
        hcode: hospital.hcode,
        position: [coord.lon, coord.lat],
        count: hospital.counts.total,
        color: hospitalColor(hospital, mode),
        isHigh: hospital.counts.high > 0,
      })),
      routes,
      homes: new Map((areas ?? []).map((area) => [area.code, area.total])),
      selected,
    }),
    [layer, placed, routes, areas, selected, mode],
  );

  const labels = useMemo<Label[]>(
    () =>
      homes
        ? (areas ?? []).slice(0, NAMED_AREAS).map((area) => ({
            target: { kind: 'area', id: area.code },
            name: `ต.${area.name}`,
            count: area.total,
          }))
        : placed
            .filter(({ hospital }) => hospital.counts.total > 0)
            .map(({ hospital }) => ({
              target: { kind: 'hospital', id: hospital.hcode },
              name: hospital.name,
              count: hospital.counts.total,
              dot: hospitalColor(hospital, mode),
            })),
    [homes, areas, placed, mode],
  );

  // Names follow the land as it turns, so they are moved without React.
  const moveLabels = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    moveLabels.current = () => {
      if (!scene || !frame.current) return;
      const boxes = labels.flatMap(({ target, count }) => {
        const key = labelKey(target);
        const node = labelNodes.current.get(key);
        const point = node && scene.screenPoint(target);
        if (!point) return [];
        const slack = node.style.visibility === 'visible' ? 0 : LABEL_SLACK_PX;
        return {
          id: key,
          x: point.x,
          y: point.y - 6,
          width: node.offsetWidth + slack,
          height: node.offsetHeight + slack,
          priority: target.id === selected ? Infinity : count,
        };
      });
      const { clientWidth: width, clientHeight: height } = frame.current;
      const visible = placeLabels(boxes, { width, height });
      for (const { id, x, y } of boxes) {
        const node = labelNodes.current.get(id)!;
        node.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
        node.style.visibility = visible.has(id) ? 'visible' : 'hidden';
      }
    };
    moveLabels.current();
  }, [scene, labels, selected]);

  // The drawing lives as long as its canvas.
  useEffect(() => {
    const node = canvas.current;
    const box = frame.current;
    if (!shapes || !node || !box) return;
    let drawing: Scene | null = null;
    let gone = false;
    const watchers: { disconnect(): void }[] = [];
    let onScreen = true;
    const setActive = () => drawing?.setActive(onScreen && !document.hidden);
    void import('@/lib/province3d/scene')
      .then(({ ProvinceScene: SceneClass, openContext }) => {
        if (gone) return;
        const context = openContext(node);
        if (!context) return markScene3dFailed();
        const created = new SceneClass(node, context, {
          shapes,
          theme: sceneTheme(mode),
          still: reducedMotion(),
          zoomable,
          drifting,
          onFrame: () => moveLabels.current(),
          onLost: markScene3dFailed,
        });
        drawing = created;
        created.resize(box.clientWidth, box.clientHeight);
        const size = new ResizeObserver(() => created.resize(box.clientWidth, box.clientHeight));
        size.observe(box);
        const sight = new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting;
          setActive();
        });
        sight.observe(box);
        watchers.push(size, sight);
        document.addEventListener('visibilitychange', setActive);
        setScene(created);
      })
      .catch(markScene3dFailed);
    return () => {
      gone = true;
      watchers.forEach((watcher) => watcher.disconnect());
      document.removeEventListener('visibilitychange', setActive);
      drawing?.dispose();
      setScene(null);
    };
  }, [shapes, mode, zoomable, drifting]);

  useEffect(() => {
    if (failed) markScene3dFailed();
  }, [failed]);

  useEffect(() => scene?.show(data), [scene, data]);

  const pointAt = useCallback((event: React.PointerEvent) => {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - left, y: event.clientY - top };
  }, []);

  const onPointerMove = (event: React.PointerEvent) => {
    if (!scene || press.current || event.pointerType === 'touch') return;
    const point = pointAt(event);
    const target = scene.pick(point.x, point.y);
    event.currentTarget.classList.toggle('cursor-pointer', target !== null);
    setHover(target && { target, ...point });
  };
  const onPointerUp = (event: React.PointerEvent) => {
    const start = press.current;
    press.current = null;
    if (!scene || !start) return;
    const { x, y } = pointAt(event);
    if (Math.hypot(x - start.x, y - start.y) > CLICK_SLOP_PX) return;
    const target = scene.pick(x, y);
    if (target) onSelect(target);
  };

  const kiosk = mode === 'kiosk';
  return (
    <div ref={frame} aria-busy={scene === null} className="relative h-full w-full overflow-hidden">
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={cn(
          'absolute inset-0 h-full w-full cursor-grab transition-opacity duration-500 active:cursor-grabbing',
          scene === null && 'opacity-0',
        )}
        onPointerDown={(event) => {
          press.current = pointAt(event);
          setHover(null);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (press.current = null)}
        onPointerLeave={() => setHover(null)}
      />
      {labels.map(({ target, name, count, dot }) => (
        <button
          key={labelKey(target)}
          ref={(node) => {
            const key = labelKey(target);
            if (node) labelNodes.current.set(key, node);
            else labelNodes.current.delete(key);
          }}
          type="button"
          aria-label={`${name} ${count.toLocaleString('en-US')} ราย`}
          aria-pressed={target.id === selected}
          onClick={() => onSelect(target)}
          style={{ visibility: 'hidden' }}
          className={cn(
            'absolute left-0 top-0 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption outline-none focus-visible:ring-2 focus-visible:ring-brand',
            kiosk
              ? 'bg-black/55 text-white hover:bg-black/80'
              : 'bg-surface-card/90 text-ink shadow-soft hover:bg-surface-card',
            target.id === selected && 'ring-2 ring-brand',
          )}
        >
          {dot && (
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: dot }} />
          )}
          {name}
          <span className="font-semibold tabular-nums">{count.toLocaleString('en-US')}</span>
        </button>
      ))}
      {hover && (
        <SceneTooltip hover={hover} frame={frame.current} kiosk={kiosk}>
          {hover.target.kind === 'hospital' ? (
            <HospitalPopup
              hospital={hospitals.find((h) => h.hcode === hover.target.id)}
              kiosk={kiosk}
            />
          ) : (
            <AreaPopup code={hover.target.id} shapes={shapes} areas={areas} />
          )}
        </SceneTooltip>
      )}
      {zoomable && scene && (
        <div className="absolute bottom-3 right-3 flex flex-col overflow-hidden rounded-lg border border-border bg-surface-card shadow-soft">
          <ViewButton label="ขยายแผนที่" icon={Plus} onClick={() => scene.zoomBy(0.8)} />
          <ViewButton label="ย่อแผนที่" icon={Minus} onClick={() => scene.zoomBy(1.25)} />
          <ViewButton label="กลับมุมมองเริ่มต้น" icon={RotateCcw} onClick={() => scene.resetView()} />
        </div>
      )}
    </div>
  );
}

function ViewButton({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Plus;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-10 w-10 place-items-center text-ink-muted outline-none hover:bg-brand-soft hover:text-brand focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

/** Beside the pointer, on the side with room. */
function SceneTooltip({
  hover: { x, y },
  frame,
  kiosk,
  children,
}: {
  hover: { x: number; y: number };
  frame: HTMLDivElement | null;
  kiosk: boolean;
  children: React.ReactNode;
}) {
  const toLeft = x + TOOLTIP_WIDTH_PX > (frame?.clientWidth ?? 0);
  const above = y + TOOLTIP_HEIGHT_PX > (frame?.clientHeight ?? 0);
  return (
    <div
      role="tooltip"
      style={{
        left: x + (toLeft ? -14 : 14),
        top: y + (above ? -14 : 14),
        transform: `translate(${toLeft ? '-100%' : '0'}, ${above ? '-100%' : '0'})`,
      }}
      className={cn(
        'pointer-events-none absolute z-10 rounded-lg p-2 shadow-soft',
        kiosk ? 'bg-black/85' : 'border border-border bg-surface-card',
      )}
    >
      {children}
    </div>
  );
}

function HospitalPopup({
  hospital,
  kiosk,
}: {
  hospital: DashboardHospital | undefined;
  kiosk: boolean;
}) {
  if (!hospital) return null;
  const { name, level, hcode } = hospital;
  return kiosk ? (
    <KioskMapTooltip pin={{ live: hospital, name, level, hcode }} />
  ) : (
    <HospitalMapTooltip name={name} hospital={hospital} />
  );
}

function AreaPopup({
  code,
  shapes,
  areas,
}: {
  code: string;
  shapes: ReturnType<typeof useAreaShapes>['shapes'];
  areas: PregnancyMapArea[] | null;
}) {
  const place = shapes?.tambons.features.find((f) => f.properties.code === code)?.properties;
  if (!place) return null;
  return (
    <AreaTooltip
      name={place.name}
      districtName={place.district}
      area={areas && (areas.find((a) => a.code === code) ?? 'nobody')}
    />
  );
}
