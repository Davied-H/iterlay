import { memo, useLayoutEffect, useRef, useState } from "react";
import { ReactFlow, ReactFlowProvider, useReactFlow, useStore } from "@xyflow/react";
import type { VideoProviderConfig } from "@shared/types";
import { canvasNodeTypes, createCanvasNodeData, getCanvasNodeDefinition } from "./NodeRegistry";
import { cloneWheelEvent } from "./canvas-wheel-gesture";
import { centerNodeAtDrop, type CanvasDropPoint } from "./canvas-drop";

const nodeTypes = {
  canvas: "codeCanvasNode", text: "textNode", note: "noteNode", link: "linkNode",
  generation: "generationNode", "video-generation": "videoGenerationNode"
} as const;
export type CanvasPlacementType = keyof typeof nodeTypes;

interface PlacementProps {
  type: CanvasPlacementType;
  label: string;
  initialPointer?: CanvasDropPoint;
  providers: VideoProviderConfig[];
  providerId?: string;
  advanced: boolean;
  audio: boolean;
  onPlace: (position: CanvasDropPoint) => void;
  onCancel: () => void;
}

const noop = () => undefined;

// 只在放置期间测量空节点，独立的视口不会写入画板、历史或选区。
const PlacementMeasure = memo(function PlacementMeasure({ type, providers, providerId, advanced, audio }: Pick<PlacementProps, "type" | "providers" | "providerId" | "advanced" | "audio">) {
  const provider = providers.find(item => item.id === providerId) ?? providers[0];
  const renderer = nodeTypes[type];
  const data = createCanvasNodeData(renderer, type === "video-generation" ? {
    providerOptions: providers, providerId: provider?.id, model: provider?.model ?? "",
    advancedVideoModesEnabled: advanced, onSelectImage: noop, onSelectVideo: noop,
    onChooseAudio: audio ? noop : undefined
  } : type === "link" ? { displayWidth: 800, viewMode: "preview" }
    : type === "text" ? { presentation: "plain" } : {});
  const nodes = [{ id: "placement", type: renderer, data, position: { x: 0, y: 0 } }];
  return (
    <ReactFlowProvider initialNodes={nodes}>
      <ReactFlow id="placement-measure" nodes={nodes} nodeTypes={canvasNodeTypes}
        nodesFocusable={false} nodesDraggable={false} nodesConnectable={false}
        elementsSelectable={false} deleteKeyCode={null} selectionKeyCode={null}
        multiSelectionKeyCode={null} panActivationKeyCode={null} zoomActivationKeyCode={null}
        proOptions={{ hideAttribution: true }} />
    </ReactFlowProvider>
  );
});

export function CanvasPlacement(props: PlacementProps) {
  const { type, label, initialPointer, onPlace, onCancel } = props;
  const zoom = useStore(state => state.transform[2]);
  const { screenToFlowPosition } = useReactFlow();
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bounds = frame.current?.parentElement?.getBoundingClientRect();
    if (!frame.current || !bounds || !initialPointer) return;
    frame.current.style.left = (initialPointer.x - bounds.left) + "px";
    frame.current.style.top = (initialPointer.y - bounds.top) + "px";
    frame.current.style.visibility = "visible";
  }, [initialPointer]);
  const measure = useRef<HTMLDivElement>(null);
  const definition = getCanvasNodeDefinition(nodeTypes[type]);
  const [size, setSize] = useState({ width: definition.defaultWidth, height: definition.defaultHeight });
  const [placing, setPlacing] = useState(false);
  const placementTimer = useRef<number | null>(null);
  useLayoutEffect(() => () => { if (placementTimer.current !== null) window.clearTimeout(placementTimer.current); }, []);
  useLayoutEffect(() => {
    const card = measure.current?.querySelector<HTMLElement>(".react-flow__node > section");
    if (!card) return;
    const update = () => {
      const { width, height } = card.getBoundingClientRect();
      if (width && height) setSize(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(card);
    return () => observer.disconnect();
  }, [type]);

  return (
    <div className="canvas-placement-layer nopan nodrag"
      onWheel={event => {
        event.stopPropagation();
        event.currentTarget.parentElement?.querySelector(".react-flow__renderer")
          ?.dispatchEvent(cloneWheelEvent(event.nativeEvent));
      }}
      onPointerMove={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!frame.current) return;
        frame.current.style.left = (event.clientX - bounds.left) + "px";
        frame.current.style.top = (event.clientY - bounds.top) + "px";
        frame.current.style.visibility = "visible";
      }}
      onPointerLeave={() => { if (frame.current) frame.current.style.visibility = "hidden"; }}
      onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onCancel(); }}
      onClick={event => {
        if (event.button !== 0 || placing) return;
        event.stopPropagation();
        const point = screenToFlowPosition({ x: event.clientX, y: event.clientY }, { snapToGrid: false });
        const placement = centerNodeAtDrop(point, size.width, size.width, size.height);
        setPlacing(true);
        if (frame.current) frame.current.classList.add("is-placing");
        placementTimer.current = window.setTimeout(() => onPlace(placement), 140);
      }}
    >
      {type !== "canvas" && (
        <div className="canvas-placement-measure" aria-hidden="true" inert ref={measure}>
          <PlacementMeasure type={type} providers={props.providers} providerId={props.providerId} advanced={props.advanced} audio={props.audio} />
        </div>
      )}
      <div ref={frame} aria-hidden="true" className="canvas-node-placement-preview"
        style={{ ...size, transform: `translate(-50%, -50%) scale(${zoom})` }}>
        <div className="canvas-placement-skeleton" aria-hidden="true">
          <span className="canvas-placement-skeleton__header"><i />{label}</span>
          <span className="canvas-placement-skeleton__line canvas-placement-skeleton__line--wide" />
          <span className="canvas-placement-skeleton__line" />
          <span className="canvas-placement-skeleton__line canvas-placement-skeleton__line--short" />
        </div>
      </div>
    </div>
  );
}
