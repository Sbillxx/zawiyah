'use client';

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Users,
  Building2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  MapPin,
  MousePointer,
  ChevronLeft,
  ChevronRight,
  Crown,
  Building,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import {
  INDONESIA_PROVINCES,
  ZAWIYAH_NODES,
  CORRIDOR_ARCS,
  MAP_DIMENSIONS,
  ZawiyahMapNode,
} from '../data/indonesiaMapData';

interface NusantaraZawiyahMapProps {
  nodes?: ZawiyahMapNode[];
  focusedNode?: ZawiyahMapNode | null;
  selectedClusterName?: string | null;
  onSelectCluster?: (clusterName: string | null) => void;
  onHoverCluster?: (clusterName: string | null) => void;
  onSelectZawiyah?: (node: ZawiyahMapNode | null) => void;
}

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BASE_VB: ViewBox = {
  x: 0,
  y: 29,
  w: MAP_DIMENSIONS.width,
  h: MAP_DIMENSIONS.height,
};

const MIN_ZOOM = 0.9;
const MAX_ZOOM = 12.0;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, parseFloat(z.toFixed(3))));
}

function calcPinScale(z: number): number {
  return Math.max(0.18, parseFloat((1 / Math.pow(z, 0.72)).toFixed(4)));
}

export const NusantaraZawiyahMap: React.FC<NusantaraZawiyahMapProps> = ({
  nodes,
  focusedNode,
  onSelectZawiyah,
}) => {
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Live connected nodes state (synced with database)
  const [activeNodes, setActiveNodes] = useState<ZawiyahMapNode[]>(nodes || ZAWIYAH_NODES);

  useEffect(() => {
    if (nodes && nodes.length > 0) {
      setActiveNodes(nodes);
    }
  }, [nodes]);

  // Direct fetch from /api/zawiyah if nodes not supplied from props
  useEffect(() => {
    if (!nodes || nodes.length === 0) {
      fetch('/api/zawiyah')
        .then((res) => res.json())
        .then((json) => {
          if (json.success && Array.isArray(json.data) && json.data.length > 0) {
            const dbMap = new Map<string, any>(json.data.map((z: any) => [z.id, z]));
            setActiveNodes((prev) =>
              prev.map((node) => {
                const db = dbMap.get(node.id);
                if (db) {
                  return {
                    ...node,
                    nama: db.nama || node.nama,
                    tipe: db.tipe || node.tipe,
                    kota: db.kota || node.kota,
                    jamaah: typeof db.jamaah === 'number' ? db.jamaah : node.jamaah,
                    pengurus: db.ketua_zawiyah || db.pengurus || node.pengurus,
                  };
                }
                return node;
              })
            );
          }
        })
        .catch(() => {});
    }
  }, [nodes]);

  // Committed crisp SVG viewBox (vector-sharp at EVERY zoom level, never stretched bitmap!)
  const [viewBox, setViewBox] = useState<ViewBox>(BASE_VB);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Active gesture delta transform (GPU translate3d + scale ONLY during active drag/pinch/wheel)
  const viewBoxRef = useRef<ViewBox>(BASE_VB);
  const deltaRef = useRef<{ dx: number; dy: number; scale: number }>({ dx: 0, dy: 0, scale: 1 });
  const isDraggingRef = useRef<boolean>(false);
  const dragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const didMoveRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const wheelSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Two-finger pinch zoom refs
  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startMidX: number;
    startMidY: number;
  }>({
    active: false,
    startDist: 0,
    startMidX: 0,
    startMidY: 0,
  });

  useEffect(() => {
    viewBoxRef.current = viewBox;
  }, [viewBox]);

  const zoom = useMemo(() => clampZoom(BASE_VB.w / viewBox.w), [viewBox.w]);
  const isAtDefaultView = useMemo(
    () =>
      Math.abs(viewBox.x - BASE_VB.x) < 1 &&
      Math.abs(viewBox.y - BASE_VB.y) < 1 &&
      Math.abs(viewBox.w - BASE_VB.w) < 2,
    [viewBox]
  );

  // Apply GPU delta transform directly on canvasRef during active gesture
  const applyDeltaImmediate = useCallback((dx: number, dy: number, scale: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (dx === 0 && dy === 0 && scale === 1) {
      canvas.style.transform = 'none';
      return;
    }
    canvas.style.transform = `translate3d(${dx}px, ${dy}px, 0px) scale(${scale})`;
  }, []);

  /**
   * Convert the temporary CSS delta transform (dx, dy, scale) into an exact SVG viewBox
   * using getScreenCTM().inverse(), then clear CSS transform so the SVG re-renders
   * as 100% razor-sharp native vectors with zero pixelation or blur.
   */
  const commitDeltaToViewBox = useCallback(() => {
    const { dx, dy, scale } = deltaRef.current;
    if (dx === 0 && dy === 0 && scale === 1) return;

    const svg = svgRef.current;
    const el = containerRef.current;
    if (!svg || !el) {
      deltaRef.current = { dx: 0, dy: 0, scale: 1 };
      applyDeltaImmediate(0, 0, 1);
      return;
    }

    // Ensure current delta transform is flushed on canvas before reading CTM
    applyDeltaImmediate(dx, dy, scale);

    const ctm = svg.getScreenCTM();
    const rect = el.getBoundingClientRect();
    if (!ctm) {
      deltaRef.current = { dx: 0, dy: 0, scale: 1 };
      applyDeltaImmediate(0, 0, 1);
      return;
    }

    const inv = ctm.inverse();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const svgCenterX = cx * inv.a + cy * inv.c + inv.e;
    const svgCenterY = cx * inv.b + cy * inv.d + inv.f;

    const curVb = viewBoxRef.current;
    const nextZoom = clampZoom((BASE_VB.w / curVb.w) * scale);

    let nextVb: ViewBox;
    if (nextZoom <= 1.03 && Math.abs(svgCenterX - (BASE_VB.x + BASE_VB.w / 2)) < 40) {
      nextVb = BASE_VB;
    } else {
      const nextW = BASE_VB.w / nextZoom;
      const nextH = BASE_VB.h / nextZoom;
      nextVb = {
        x: parseFloat((svgCenterX - nextW / 2).toFixed(3)),
        y: parseFloat((svgCenterY - nextH / 2).toFixed(3)),
        w: parseFloat(nextW.toFixed(3)),
        h: parseFloat(nextH.toFixed(3)),
      };
    }

    deltaRef.current = { dx: 0, dy: 0, scale: 1 };
    applyDeltaImmediate(0, 0, 1);
    viewBoxRef.current = nextVb;
    setViewBox(nextVb);
  }, [applyDeltaImmediate]);

  // Selection & Hover state
  const [hoveredNode, setHoveredNode] = useState<ZawiyahMapNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<ZawiyahMapNode | null>(null);

  // Keep selected node updated if live activeNodes changes
  useEffect(() => {
    if (selectedNode) {
      const match = activeNodes.find((n) => n.id === selectedNode.id);
      if (match && (match.pengurus !== selectedNode.pengurus || match.jamaah !== selectedNode.jamaah)) {
        setSelectedNode(match);
      }
    }
  }, [activeNodes, selectedNode]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Pusat' | 'Utama' | 'Cabang'>('ALL');

  // Inverse scale for pins: Keeps pins sharp, crisp, and constant size at all zoom levels
  const pinScale = useMemo(() => calcPinScale(zoom), [zoom]);

  // Filtered nodes based on search & type
  const visibleNodes = useMemo(() => {
    let result = activeNodes;
    if (typeFilter !== 'ALL') {
      result = result.filter((n) => n.tipe === typeFilter);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (n) =>
          n.nama.toLowerCase().includes(q) ||
          n.kota.toLowerCase().includes(q) ||
          n.provinsi.toLowerCase().includes(q) ||
          n.pengurus.toLowerCase().includes(q)
      );
    }
    return result;
  }, [activeNodes, typeFilter, searchQuery]);

  // Crisp vector flyTo camera (updates viewBox directly so center is 100% exact & never blurry)
  const flyTo = useCallback((targetX: number, targetY: number, targetZoom: number) => {
    deltaRef.current = { dx: 0, dy: 0, scale: 1 };
    applyDeltaImmediate(0, 0, 1);

    const clampedZ = clampZoom(targetZoom);
    const nextW = BASE_VB.w / clampedZ;
    const nextH = BASE_VB.h / clampedZ;
    const nextVb: ViewBox = {
      x: parseFloat((targetX - nextW / 2).toFixed(3)),
      y: parseFloat((targetY - nextH / 2).toFixed(3)),
      w: parseFloat(nextW.toFixed(3)),
      h: parseFloat(nextH.toFixed(3)),
    };
    viewBoxRef.current = nextVb;
    setViewBox(nextVb);
  }, [applyDeltaImmediate]);

  // Respond to external focusedNode (e.g. clicking "Peta" from list view)
  useEffect(() => {
    if (focusedNode) {
      flyTo(focusedNode.x, focusedNode.y, 5.2);
      setSelectedNode(focusedNode);
    }
  }, [focusedNode, flyTo]);

  // Focus handlers for 2 Pillars
  const handleFocusPusat = useCallback(() => {
    const pusatNode = activeNodes.find((n) => n.tipe === 'Pusat');
    if (pusatNode) {
      flyTo(pusatNode.x, pusatNode.y, 4.8);
      setSelectedNode(pusatNode);
      if (onSelectZawiyah) onSelectZawiyah(pusatNode);
    }
  }, [activeNodes, flyTo, onSelectZawiyah]);

  const handleFocusUtama = useCallback(() => {
    const utamaNode = activeNodes.find((n) => n.tipe === 'Utama');
    if (utamaNode) {
      flyTo(utamaNode.x, utamaNode.y, 4.8);
      setSelectedNode(utamaNode);
      if (onSelectZawiyah) onSelectZawiyah(utamaNode);
    }
  }, [activeNodes, flyTo, onSelectZawiyah]);

  // Reset to full archipelago overview
  const handleResetZoom = useCallback(() => {
    deltaRef.current = { dx: 0, dy: 0, scale: 1 };
    applyDeltaImmediate(0, 0, 1);
    viewBoxRef.current = BASE_VB;
    setViewBox(BASE_VB);
    setSelectedNode(null);
    setHoveredNode(null);
    setSearchQuery('');
    setTypeFilter('ALL');
    if (onSelectZawiyah) onSelectZawiyah(null);
  }, [applyDeltaImmediate, onSelectZawiyah]);

  // Zoom controls anchored cleanly at current view center
  const handleZoomIn = () => {
    const curVb = viewBoxRef.current;
    const prevZ = BASE_VB.w / curVb.w;
    const step = prevZ >= 5 ? 1.5 : prevZ >= 2.5 ? 1.0 : 0.7;
    const nextZ = clampZoom(prevZ + step);
    const cx = curVb.x + curVb.w / 2;
    const cy = curVb.y + curVb.h / 2;
    flyTo(cx, cy, nextZ);
  };

  const handleZoomOut = () => {
    const curVb = viewBoxRef.current;
    const prevZ = BASE_VB.w / curVb.w;
    const step = prevZ > 5 ? 1.5 : prevZ > 2.5 ? 1.0 : 0.7;
    const nextZ = clampZoom(prevZ - step);
    if (nextZ <= 1.05) {
      deltaRef.current = { dx: 0, dy: 0, scale: 1 };
      applyDeltaImmediate(0, 0, 1);
      viewBoxRef.current = BASE_VB;
      setViewBox(BASE_VB);
      return;
    }
    const cx = curVb.x + curVb.w / 2;
    const cy = curVb.y + curVb.h / 2;
    flyTo(cx, cy, nextZ);
  };

  /**
   * Exact Voronoi / nearest-node hit-test using SVG getScreenCTM().inverse().
   * Guarantees hovering or tapping a node always selects the node visually closest
   * to the pointer/finger.
   */
  const findNearestNode = useCallback(
    (clientX: number, clientY: number, isTouch: boolean): ZawiyahMapNode | null => {
      const svg = svgRef.current;
      if (!svg || visibleNodes.length === 0) return null;

      const ctm = svg.getScreenCTM();
      if (!ctm) return null;

      const inv = ctm.inverse();
      const svgX = clientX * inv.a + clientY * inv.c + inv.e;
      const svgY = clientX * inv.b + clientY * inv.d + inv.f;

      const pxPerSvgUnit = Math.hypot(ctm.a, ctm.b) || 1;
      const maxHitPx = isTouch ? 24 : 15;
      const maxDistSvg = maxHitPx / pxPerSvgUnit;
      const maxDistSq = maxDistSvg * maxDistSvg;

      let bestNode: ZawiyahMapNode | null = null;
      let bestDistSq = maxDistSq;

      for (let i = 0; i < visibleNodes.length; i++) {
        const node = visibleNodes[i];
        const dx = node.x - svgX;
        const dy = node.y - svgY;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          bestNode = node;
        }
      }

      return bestNode;
    },
    [visibleNodes]
  );

  // Node selection toggle
  const handleNodeSelect = useCallback(
    (node: ZawiyahMapNode) => {
      if (selectedNode?.id === node.id) {
        setSelectedNode(null);
        if (onSelectZawiyah) onSelectZawiyah(null);
      } else {
        setSelectedNode(node);
        if (onSelectZawiyah) onSelectZawiyah(node);
      }
    },
    [selectedNode, onSelectZawiyah]
  );

  // Native wheel zoom listener (passive: false) -> GPU delta during wheel, crisp viewBox commit on settle
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const offsetX = e.clientX - centerX;
      const offsetY = e.clientY - centerY;

      const baseZ = BASE_VB.w / viewBoxRef.current.w;
      const factor = e.deltaY < 0 ? 1.18 : 0.85;
      const prevScale = deltaRef.current.scale;
      const targetZ = clampZoom(baseZ * prevScale * factor);
      const nextScale = targetZ / baseZ;
      const ratio = nextScale / prevScale;

      deltaRef.current = {
        dx: offsetX - (offsetX - deltaRef.current.dx) * ratio,
        dy: offsetY - (offsetY - deltaRef.current.dy) * ratio,
        scale: nextScale,
      };
      applyDeltaImmediate(deltaRef.current.dx, deltaRef.current.dy, deltaRef.current.scale);

      if (wheelSyncTimerRef.current) {
        clearTimeout(wheelSyncTimerRef.current);
      }
      wheelSyncTimerRef.current = setTimeout(() => {
        commitDeltaToViewBox();
      }, 90);
    };

    el.addEventListener('wheel', handleWheelNative, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheelNative);
      if (wheelSyncTimerRef.current) clearTimeout(wheelSyncTimerRef.current);
    };
  }, [applyDeltaImmediate, commitDeltaToViewBox]);

  // Memoized Indonesian Province Paths (pure CSS hover -> zero React re-renders)
  const provinceElements = useMemo(() => {
    return INDONESIA_PROVINCES.map((prov) => (
      <path key={prov.id} d={prov.path} className="indonesia-province cursor-pointer" />
    ));
  }, []);

  // Memoized corridor flow arcs connecting Pusat to Utama & regions
  const corridorArcElements = useMemo(() => {
    return CORRIDOR_ARCS.map((arc) => (
      <path
        key={arc.id}
        d={arc.d}
        fill="none"
        stroke={isDark ? '#85E7B7' : '#3B4D36'}
        strokeWidth={arc.id === 'arc-jakarta' ? 1.4 : 0.8}
        strokeDasharray={arc.id === 'arc-jakarta' ? '4 3' : '3 4'}
        opacity={isDark ? (arc.id === 'arc-jakarta' ? 0.75 : 0.4) : arc.id === 'arc-jakarta' ? 0.65 : 0.3}
      />
    ));
  }, [isDark]);

  // Active nodes for cyclical browsing inside the bottom sheet drawer
  const currentNodeIdx = useMemo(() => {
    if (!selectedNode) return -1;
    return visibleNodes.findIndex((n) => n.id === selectedNode.id);
  }, [selectedNode, visibleNodes]);

  const handlePrevNode = () => {
    if (visibleNodes.length === 0) return;
    const nextIdx = (currentNodeIdx - 1 + visibleNodes.length) % visibleNodes.length;
    const nextNode = visibleNodes[nextIdx];
    setSelectedNode(nextNode);
    flyTo(nextNode.x, nextNode.y, Math.max(3.5, zoom));
  };

  const handleNextNode = () => {
    if (visibleNodes.length === 0) return;
    const nextIdx = (currentNodeIdx + 1) % visibleNodes.length;
    const nextNode = visibleNodes[nextIdx];
    setSelectedNode(nextNode);
    flyTo(nextNode.x, nextNode.y, Math.max(3.5, zoom));
  };

  // Mouse pan & hover handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    isDraggingRef.current = true;
    didMoveRef.current = false;
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDraggingRef.current) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (!didMoveRef.current && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
        didMoveRef.current = true;
        setIsDragging(true);
      }

      deltaRef.current = { dx, dy, scale: deltaRef.current.scale };
      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          applyDeltaImmediate(deltaRef.current.dx, deltaRef.current.dy, deltaRef.current.scale);
          rafIdRef.current = null;
        });
      }
      return;
    }

    // Hover hit-test throttled per animation frame
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (!hoverRafRef.current) {
      hoverRafRef.current = requestAnimationFrame(() => {
        const hit = findNearestNode(clientX, clientY, false);
        setHoveredNode((prev) => (prev?.id === hit?.id ? prev : hit));
        hoverRafRef.current = null;
      });
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const wasDragging = isDraggingRef.current;
    const moved = didMoveRef.current;
    isDraggingRef.current = false;
    setIsDragging(false);

    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    if (wasDragging && moved) {
      commitDeltaToViewBox();
    } else if (wasDragging && !moved) {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && svgRef.current?.contains(targetEl)) {
        const hit = findNearestNode(e.clientX, e.clientY, false);
        if (hit) {
          handleNodeSelect(hit);
        }
      }
    }
  };

  const handleMouseLeave = () => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      setIsDragging(false);
      commitDeltaToViewBox();
    }
    setHoveredNode(null);
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (hoverRafRef.current) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
  };

  // Touch pan, pinch-zoom (anchored at midpoint), and tap-to-select handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      pinchRef.current.active = false;
      isDraggingRef.current = true;
      didMoveRef.current = false;
      dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2) {
      isDraggingRef.current = false;
      didMoveRef.current = true;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      pinchRef.current = {
        active: true,
        startDist: Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1,
        startMidX: (t0.clientX + t1.clientX) / 2,
        startMidY: (t0.clientY + t1.clientY) / 2,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && isDraggingRef.current && !pinchRef.current.active) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        didMoveRef.current = true;
      }

      deltaRef.current = { dx, dy, scale: 1 };
      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          applyDeltaImmediate(deltaRef.current.dx, deltaRef.current.dy, deltaRef.current.scale);
          rafIdRef.current = null;
        });
      }
    } else if (e.touches.length === 2 && pinchRef.current.active) {
      const el = containerRef.current;
      if (!el) return;

      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const newDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const newMidX = (t0.clientX + t1.clientX) / 2;
      const newMidY = (t0.clientY + t1.clientY) / 2;

      const baseZ = BASE_VB.w / viewBoxRef.current.w;
      const rawScale = newDist / pinchRef.current.startDist;
      const clampedZ = clampZoom(baseZ * rawScale);
      const safeScale = clampedZ / baseZ;

      const rect = el.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const startOffsetX = pinchRef.current.startMidX - centerX;
      const startOffsetY = pinchRef.current.startMidY - centerY;
      const midDeltaX = newMidX - pinchRef.current.startMidX;
      const midDeltaY = newMidY - pinchRef.current.startMidY;

      deltaRef.current = {
        dx: startOffsetX * (1 - safeScale) + midDeltaX,
        dy: startOffsetY * (1 - safeScale) + midDeltaY,
        scale: safeScale,
      };

      if (!rafIdRef.current) {
        rafIdRef.current = requestAnimationFrame(() => {
          applyDeltaImmediate(deltaRef.current.dx, deltaRef.current.dy, deltaRef.current.scale);
          rafIdRef.current = null;
        });
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    // Handle clean tap on touch device (no drag, no pinch)
    if (!didMoveRef.current && !pinchRef.current.active && e.changedTouches.length === 1) {
      const touch = e.changedTouches[0];
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && svgRef.current?.contains(targetEl)) {
        const hit = findNearestNode(touch.clientX, touch.clientY, true);
        if (hit) {
          e.preventDefault();
          handleNodeSelect(hit);
        }
      }
    }

    if (e.touches.length === 0) {
      isDraggingRef.current = false;
      pinchRef.current.active = false;
      setIsDragging(false);
      commitDeltaToViewBox();
    } else if (e.touches.length === 1 && pinchRef.current.active) {
      // Commit pinch cleanly before transitioning to 1-finger pan
      commitDeltaToViewBox();
      pinchRef.current.active = false;
      isDraggingRef.current = true;
      dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }
  };

  // Show tooltip ONLY for actively hovered or selected node (never permanently block Tasikmalaya/Jakarta!)
  const labelNodes = useMemo(() => {
    const items: ZawiyahMapNode[] = [];
    if (selectedNode && visibleNodes.some((n) => n.id === selectedNode.id)) {
      items.push(selectedNode);
    }
    if (
      hoveredNode &&
      hoveredNode.id !== selectedNode?.id &&
      visibleNodes.some((n) => n.id === hoveredNode.id)
    ) {
      items.push(hoveredNode);
    }
    return items;
  }, [visibleNodes, hoveredNode, selectedNode]);

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{ touchAction: 'none' }}
      className={`relative w-full h-[340px] sm:h-[500px] lg:h-[680px] bg-[#FBF9F5] dark:bg-[#152014] overflow-hidden select-none transition-colors duration-400 ${
        isDragging ? 'cursor-grabbing' : hoveredNode ? 'cursor-pointer' : 'cursor-grab'
      }`}
    >
      {/* Top Floating HUD: Controls & Navigation */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="absolute top-2.5 sm:top-4 left-2.5 sm:left-4 right-2.5 sm:right-4 z-20 flex flex-col gap-2 pointer-events-none"
      >
        {/* Row 1: Status Pill & Zoom Controls */}
        <div className="flex items-center justify-between gap-2">
          {/* Left: Mode Badge */}
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 dark:bg-[#1E2C1C]/95 sm:backdrop-blur-md border border-[#243324]/12 dark:border-white/15 shadow-xs text-xs text-[#243324] dark:text-[#F4EFE6]">
            <span className="w-2 h-2 rounded-full shrink-0 bg-emerald-500 animate-pulse" />
            <span className="font-medium whitespace-nowrap">
              <span>{activeNodes.length} Titik Zawiyah Nusantara</span>
            </span>
            <span className="text-[#657351] dark:text-[#A3B59E] font-semibold text-[11px]">
              ({Math.round(zoom * 100)}%)
            </span>
          </div>

          {/* Right: Zoom Controls */}
          <div className="pointer-events-auto flex items-center gap-1 bg-white/95 dark:bg-[#1E2C1C]/95 sm:backdrop-blur-md rounded-xl sm:rounded-2xl border border-[#243324]/12 dark:border-white/15 p-1 shadow-xs">
            <button
              type="button"
              onClick={handleZoomIn}
              className="p-1.5 text-[#243324] dark:text-[#F4EFE6] hover:bg-[#F5F2EB] dark:hover:bg-[#2A3D28] rounded-lg sm:rounded-xl transition-colors cursor-pointer"
              title="Perbesar"
              aria-label="Perbesar"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              className="p-1.5 text-[#243324] dark:text-[#F4EFE6] hover:bg-[#F5F2EB] dark:hover:bg-[#2A3D28] rounded-lg sm:rounded-xl transition-colors cursor-pointer"
              title="Perkecil"
              aria-label="Perkecil"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            {(!isAtDefaultView || selectedNode || searchQuery || typeFilter !== 'ALL') && (
              <button
                type="button"
                onClick={handleResetZoom}
                className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#3B4D36] dark:text-[#85E7B7] hover:bg-[#F5F2EB] dark:hover:bg-[#2A3D28] rounded-lg sm:rounded-xl transition-colors cursor-pointer border-l border-[#243324]/10 dark:border-white/10"
                title="Reset Peta"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Row 2: 2 Pillar Quick Jump Chips & Search */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 pointer-events-auto">
          {/* Semua Titik Button */}
          <button
            type="button"
            onClick={handleResetZoom}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer border whitespace-nowrap flex items-center gap-1.5 ${
              !selectedNode && typeFilter === 'ALL' && !searchQuery
                ? 'bg-[#243324] dark:bg-[#85E7B7] text-white dark:text-[#142013] border-[#243324] dark:border-[#85E7B7] shadow-xs'
                : 'bg-white/95 dark:bg-[#1E2C1C]/95 text-[#4A5D44] dark:text-[#CBD7C7] hover:bg-white dark:hover:bg-[#283C26] border-[#243324]/10 dark:border-white/10'
            }`}
          >
            <span>Semua Titik</span>
            <span className="opacity-70">({activeNodes.length})</span>
          </button>

          {/* Pillar 1: Zawiyah Pusat Tasikmalaya */}
          <button
            type="button"
            onClick={handleFocusPusat}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer border whitespace-nowrap flex items-center gap-1.5 ${
              selectedNode?.tipe === 'Pusat'
                ? 'bg-emerald-800 dark:bg-emerald-400 text-white dark:text-[#0C1A0B] border-emerald-700 dark:border-emerald-300 shadow-xs ring-2 ring-emerald-500/30'
                : 'bg-white/95 dark:bg-[#1E2C1C]/95 text-emerald-800 dark:text-emerald-300 hover:bg-white dark:hover:bg-[#283C26] border-emerald-700/25'
            }`}
          >
            <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Pusat Tasikmalaya</span>
          </button>

          {/* Pillar 2: Zawiyah Utama DKI Jakarta */}
          <button
            type="button"
            onClick={handleFocusUtama}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer border whitespace-nowrap flex items-center gap-1.5 ${
              selectedNode?.tipe === 'Utama'
                ? 'bg-amber-700 dark:bg-amber-400 text-white dark:text-[#1A1205] border-amber-600 dark:border-amber-300 shadow-xs ring-2 ring-amber-500/30'
                : 'bg-white/95 dark:bg-[#1E2C1C]/95 text-amber-800 dark:text-amber-300 hover:bg-white dark:hover:bg-[#283C26] border-amber-600/25'
            }`}
          >
            <Building className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
            <span>Utama Jakarta</span>
          </button>

          {/* Filter Cabang Saja */}
          <button
            type="button"
            onClick={() => {
              setTypeFilter(typeFilter === 'Cabang' ? 'ALL' : 'Cabang');
              setSelectedNode(null);
            }}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all duration-200 cursor-pointer border whitespace-nowrap flex items-center gap-1.5 ${
              typeFilter === 'Cabang'
                ? 'bg-[#3B4D36] text-white border-[#3B4D36] shadow-xs'
                : 'bg-white/95 dark:bg-[#1E2C1C]/95 text-[#4A5D44] dark:text-[#CBD7C7] hover:bg-white dark:hover:bg-[#283C26] border-[#243324]/10 dark:border-white/10'
            }`}
          >
            <span>{activeNodes.filter((n) => n.tipe === 'Cabang').length} Cabang Lainnya</span>
          </button>
        </div>
      </div>

      {/* SVG Canvas: Crisp Native Vector ViewBox + GPU Delta Transform Only During Gestures */}
      <div
        ref={canvasRef}
        className="w-full h-full flex items-center justify-center"
        style={{ transformOrigin: 'center center' }}
      >
        <svg
          ref={svgRef}
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          className="w-full h-full"
          style={{ overflow: 'visible' }}
        >
          {/* 1. Indonesian Province Paths */}
          <g id="indonesia-provinces">{provinceElements}</g>

          {/* 2. Corridor Arcs */}
          <g id="corridor-arcs" className="pointer-events-none">
            {corridorArcElements}
          </g>

          {/* 3. ALL INDIVIDUAL ZAWIYAH PINS (Crisp pure-vector markers, zero heavy SVG filters) */}
          <g id="individual-zawiyah-nodes" className="pointer-events-none">
            {visibleNodes.map((node) => {
              const isSelected = selectedNode?.id === node.id;
              const isHovered = hoveredNode?.id === node.id;
              const isPusat = node.tipe === 'Pusat';
              const isUtama = node.tipe === 'Utama';

              const baseRadius = isPusat ? 7.2 : isUtama ? 6.2 : isSelected ? 5.2 : isHovered ? 4.4 : 3.5;

              return (
                <g key={node.id} transform={`translate(${node.x}, ${node.y}) scale(${pinScale})`}>
                  {/* GPU-composited pulse ring on Pusat & Utama */}
                  {isPusat && (
                    <circle
                      r={baseRadius + 5}
                      fill="none"
                      stroke={isDark ? '#85E7B7' : '#059669'}
                      strokeWidth={1.2}
                      className="map-pin-pulse"
                    />
                  )}
                  {isUtama && (
                    <circle
                      r={baseRadius + 4.5}
                      fill="none"
                      stroke={isDark ? '#FBD38D' : '#D97706'}
                      strokeWidth={1.2}
                      className="map-pin-pulse"
                    />
                  )}

                  {/* Lightweight pure-vector subtle shadow halo */}
                  <circle
                    cy={0.8}
                    r={baseRadius + 1}
                    fill={isPusat ? 'rgba(16,185,129,0.22)' : isUtama ? 'rgba(245,158,11,0.22)' : 'rgba(0,0,0,0.16)'}
                  />

                  {/* Selection indicator ring */}
                  {isSelected && (
                    <circle
                      r={baseRadius + 4}
                      fill="none"
                      stroke={isPusat ? '#10B981' : isUtama ? '#F59E0B' : isDark ? '#85E7B7' : '#243324'}
                      strokeWidth={1.5}
                      strokeDasharray="2.5 1.5"
                    />
                  )}

                  {/* Node Pin Marker Circle */}
                  <circle
                    r={baseRadius}
                    fill={
                      isPusat
                        ? isDark
                          ? '#10B981'
                          : '#047857'
                        : isUtama
                        ? isDark
                          ? '#F59E0B'
                          : '#D97706'
                        : isSelected
                        ? isDark
                          ? '#85E7B7'
                          : '#243324'
                        : isHovered
                        ? isDark
                          ? '#A3E635'
                          : '#3B4D36'
                        : isDark
                        ? '#658C62'
                        : '#3B4D36'
                    }
                    stroke={
                      isPusat
                        ? '#F59E0B'
                        : isUtama
                        ? '#FFFFFF'
                        : isDark
                        ? '#141E13'
                        : '#FFFFFF'
                    }
                    strokeWidth={isPusat ? 1.8 : isUtama ? 1.5 : 1}
                  />

                  {/* Pin Center Core */}
                  <circle
                    r={isPusat ? 3.0 : isUtama ? 2.6 : 1.4}
                    fill={
                      isPusat
                        ? '#FDF0D5'
                        : isUtama
                        ? '#FFFBEB'
                        : isDark
                        ? '#152014'
                        : '#F5F2EB'
                    }
                  />

                  {/* Crown symbol on Pusat pin */}
                  {isPusat && (
                    <g transform="translate(-3.5, -3.5) scale(0.42)">
                      <path d="M2 12l2.5-6 3.5 3 4-6 4 6 3.5-3 2.5 6H2z" fill="#D97706" />
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {/* 4. TOP LAYER: Active Hover/Selected Tooltip Label */}
          <g id="map-labels" className="pointer-events-none">
            {labelNodes.map((node) => {
              const isPusat = node.tipe === 'Pusat';
              const isUtama = node.tipe === 'Utama';
              const isSelected = selectedNode?.id === node.id;
              const baseRadius = isPusat ? 7.2 : isUtama ? 6.2 : isSelected ? 5.2 : 4.4;
              const labelTitle = isPusat
                ? '👑 ZW PUSAT TASIK'
                : isUtama
                ? '🏛️ ZW UTAMA JAKARTA'
                : node.nama.replace('Zawiyah ', '');
              const boxWidth = Math.max(84, Math.min(130, labelTitle.length * 3.8 + 18));

              return (
                <g key={`label-${node.id}`} transform={`translate(${node.x}, ${node.y}) scale(${pinScale})`}>
                  <g transform={`translate(0, -${baseRadius + 7})`}>
                    <rect
                      x={-boxWidth / 2}
                      y={-14}
                      width={boxWidth}
                      height={isPusat || isUtama ? 18 : 15}
                      rx={4}
                      fill={
                        isPusat
                          ? '#064E3B'
                          : isUtama
                          ? '#78350F'
                          : isDark
                          ? '#141E13'
                          : '#243324'
                      }
                      stroke={
                        isPusat
                          ? '#10B981'
                          : isUtama
                          ? '#F59E0B'
                          : isDark
                          ? '#85E7B7'
                          : '#F4EFE6'
                      }
                      strokeWidth={0.7}
                    />
                    <text
                      y={isPusat || isUtama ? -7 : -6}
                      textAnchor="middle"
                      className="text-[6.2px] font-bold select-none"
                      fill="#FFFFFF"
                    >
                      {labelTitle}
                    </text>
                    <text
                      y={isPusat || isUtama ? -0.5 : 0.5}
                      textAnchor="middle"
                      className="text-[4.8px] font-medium select-none"
                      fill={isPusat ? '#85E7B7' : isUtama ? '#FDE68A' : isDark ? '#85E7B7' : '#D1D5DB'}
                    >
                      {node.jamaah} Jamaah • {node.kota}
                    </text>
                  </g>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Floating Selected Node Drawer: Mobile Bottom Sheet / Desktop Top-Right Card */}
      <AnimatePresence>
        {selectedNode && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="absolute bottom-2 left-2 right-2 sm:bottom-auto sm:top-4 sm:right-4 sm:left-auto sm:w-[350px] max-h-[75%] sm:max-h-[90%] z-30 bg-white/95 dark:bg-[#1C291B]/95 sm:backdrop-blur-md rounded-2xl sm:rounded-3xl border border-[#243324]/12 dark:border-white/15 shadow-2xl p-4 sm:p-5 overflow-y-auto flex flex-col space-y-3 sm:space-y-4 transition-colors duration-400"
          >
            {/* Mobile Drag Handle Pill */}
            <div className="w-10 h-1 bg-black/15 dark:bg-white/20 rounded-full mx-auto sm:hidden -mt-1 mb-1 shrink-0" />

            {/* Header & Close */}
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase ${
                      selectedNode.tipe === 'Pusat'
                        ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30'
                        : selectedNode.tipe === 'Utama'
                        ? 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-500/30'
                        : 'bg-[#3B4D36]/10 dark:bg-white/10 text-[#3B4D36] dark:text-[#85E7B7]'
                    }`}
                  >
                    {selectedNode.tipe === 'Pusat' && <Crown className="w-3 h-3 text-amber-500" />}
                    {selectedNode.tipe === 'Utama' && <Building className="w-3 h-3 text-amber-600" />}
                    <span>Zawiyah {selectedNode.tipe}</span>
                  </span>
                  <span className="text-xs text-[#657351] dark:text-[#A3B59E]">{selectedNode.id}</span>
                </div>
                <h4 className="font-display text-lg sm:text-xl text-[#1F2B1D] dark:text-[#F4EFE6] font-normal leading-snug">
                  {selectedNode.nama}
                </h4>
                <p className="text-xs text-[#657351] dark:text-[#A3B59E] font-light flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>
                    {selectedNode.kota}, {selectedNode.provinsi}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="p-1.5 rounded-full hover:bg-[#243324]/8 dark:hover:bg-white/10 text-[#657351] dark:text-[#A3B59E] cursor-pointer shrink-0 transition-colors"
                aria-label="Tutup detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
              <div className="p-3 rounded-xl sm:rounded-2xl bg-[#FBF9F5] dark:bg-[#141E13] border border-[#243324]/6 dark:border-white/10">
                <div className="font-display text-xl sm:text-2xl text-[#1F2B1D] dark:text-[#F4EFE6] font-normal">
                  {selectedNode.jamaah.toLocaleString('id-ID')}
                </div>
                <div className="text-[11px] text-[#657351] dark:text-[#A3B59E] flex items-center gap-1 mt-0.5">
                  <Users className="w-3 h-3 shrink-0" />
                  <span>Jamaah Terdaftar</span>
                </div>
              </div>
              <div className="p-3 rounded-xl sm:rounded-2xl bg-[#FBF9F5] dark:bg-[#141E13] border border-[#243324]/6 dark:border-white/10">
                <div className="font-display text-xl sm:text-2xl text-[#1F2B1D] dark:text-[#F4EFE6] font-normal">
                  {selectedNode.tipe}
                </div>
                <div className="text-[11px] text-[#657351] dark:text-[#A3B59E] flex items-center gap-1 mt-0.5">
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span>Status Pilar</span>
                </div>
              </div>
            </div>

            {/* Description */}
            <div className="p-3 rounded-xl sm:rounded-2xl bg-[#E8EFE6]/70 dark:bg-[#233421] border border-[#3B4D36]/15 dark:border-white/10">
              <p className="text-xs text-[#3B4D36] dark:text-[#CBD7C7] leading-relaxed">
                {selectedNode.deskripsi}
              </p>
            </div>

            {/* Pengurus info */}
            <div className="text-xs text-[#657351] dark:text-[#A3B59E]">
              Penanggung Jawab / Pembina:{' '}
              <span className="font-medium text-[#1F2B1D] dark:text-[#F4EFE6]">{selectedNode.pengurus}</span>
            </div>

            {/* Interactive Cyclical Stepper / Navigation */}
            {visibleNodes.length > 1 && (
              <div className="flex items-center justify-between border-t border-[#243324]/10 dark:border-white/10 pt-2.5 text-xs text-[#657351] dark:text-[#A3B59E]">
                <button
                  type="button"
                  onClick={handlePrevNode}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#243324] dark:text-[#F4EFE6] cursor-pointer font-medium transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>
                <span className="font-medium text-xs text-[#1F2B1D] dark:text-[#F4EFE6]">
                  {currentNodeIdx + 1} / {visibleNodes.length} Zawiyah
                </span>
                <button
                  type="button"
                  onClick={handleNextNode}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#243324] dark:text-[#F4EFE6] cursor-pointer font-medium transition-colors"
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Hint */}
      {!selectedNode && (
        <div className="absolute bottom-2.5 left-3 right-3 pointer-events-none flex items-center justify-between text-[11px] text-[#657351] dark:text-[#A3B59E]">
          <div className="flex items-center gap-1.5 bg-white/95 dark:bg-[#141E13]/95 px-3 py-1.5 rounded-full border border-[#243324]/8 dark:border-white/10 shadow-xs">
            <MousePointer className="w-3.5 h-3.5" />
            <span className="sm:hidden">Pinch / geser peta • Ketuk titik zawiyah untuk rincian</span>
            <span className="hidden sm:inline">
              Scroll untuk zoom • Seret untuk geser • Klik titik zawiyah untuk melihat data cabang
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
