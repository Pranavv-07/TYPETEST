import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as d3 from 'd3';
import {
  FingerId,
  FingerStats,
  KeyStats,
  FingerHeatmapSnapshot,
  getFingerHeatmapData,
  FINGER_DEFINITIONS,
  generateTargetedDrillForWeakKeys
} from '../services/keystrokeAnalyticsService';
import {
  Activity,
  Hand,
  Flame,
  AlertTriangle,
  Zap,
  Target,
  RotateCcw,
  PlaySquare,
  Info,
  ChevronRight,
  BarChart3,
  Layers,
  ArrowRight
} from 'lucide-react';
import { useApp } from '../context/AppContext';

interface D3FingerHeatmapProps {
  studentId?: string;
  onStartTargetedDrill?: (drillText: string, title: string) => void;
  className?: string;
}

type HeatmapMetric = 'errorRate' | 'latency' | 'load';

export const D3FingerHeatmap: React.FC<D3FingerHeatmapProps> = ({
  studentId = 'std-24b11cs355',
  onStartTargetedDrill,
  className = ''
}) => {
  const { theme } = useApp();
  const isLight = theme === 'light';
  const [metric, setMetric] = useState<HeatmapMetric>('errorRate');
  const [selectedFinger, setSelectedFinger] = useState<FingerId | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<FingerHeatmapSnapshot>(() =>
    getFingerHeatmapData(studentId)
  );

  const handsSvgRef = useRef<SVGSVGElement>(null);
  const keyboardSvgRef = useRef<SVGSVGElement>(null);
  const balanceSvgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  // Refresh data on mount or studentId change
  useEffect(() => {
    setSnapshot(getFingerHeatmapData(studentId));
  }, [studentId]);

  // Color scales using D3
  const colorScales = useMemo(() => {
    // Error rate scale: 0% (Success Green) -> Warning Orange -> Semantic Red
    const errorScale = d3.scaleSequential<string>()
      .domain([0, 20])
      .interpolator(t => d3.interpolateRgbBasis(['#3EB75E', '#F8B81F', '#FF0003'])(t));

    // Latency scale: 120ms (Bright Blue fast) -> Warning Orange -> Semantic Red slow
    const latencyScale = d3.scaleSequential<string>()
      .domain([120, 320])
      .interpolator(t => d3.interpolateRgbBasis(['#39C0FA', '#FF8F3C', '#FF0003'])(t));

    // Load share scale: 0% (Border Gray) -> Deep Blue -> Bright Blue -> Achievement
    const loadScale = d3.scaleSequential<string>()
      .domain([0, 25])
      .interpolator(t =>
        d3.interpolateRgbBasis([
          isLight ? '#CBD5E1' : '#282F3A',
          '#03519B',
          '#39C0FA',
          '#F8B81F'
        ])(t)
      );

    return { errorScale, latencyScale, loadScale };
  }, [isLight]);

  const getMetricValueForFinger = (f: FingerStats): { value: number; formatted: string; color: string } => {
    if (metric === 'errorRate') {
      const val = f.errorRate;
      return {
        value: val,
        formatted: `${val}% error`,
        color: colorScales.errorScale(val)
      };
    } else if (metric === 'latency') {
      const val = f.avgLatencyMs;
      return {
        value: val,
        formatted: `${val}ms latency`,
        color: colorScales.latencyScale(val)
      };
    } else {
      const val = f.loadSharePercent;
      return {
        value: val,
        formatted: `${val}% of strokes`,
        color: colorScales.loadScale(val)
      };
    }
  };

  const getMetricValueForKey = (k: KeyStats): { value: number; formatted: string; color: string } => {
    if (metric === 'errorRate') {
      const val = k.errorRate;
      return {
        value: val,
        formatted: `${val}% error`,
        color: colorScales.errorScale(val)
      };
    } else if (metric === 'latency') {
      const val = k.avgLatencyMs;
      return {
        value: val,
        formatted: `${val}ms`,
        color: colorScales.latencyScale(val)
      };
    } else {
      const val = snapshot.totalKeystrokes > 0
        ? +((k.totalHits / snapshot.totalKeystrokes) * 100).toFixed(1)
        : 0;
      return {
        value: val,
        formatted: `${k.totalHits} hits`,
        color: colorScales.loadScale(val * 2)
      };
    }
  };

  // Render D3 Anatomical Hands
  useEffect(() => {
    if (!handsSvgRef.current) return;
    const svg = d3.select(handsSvgRef.current);
    svg.selectAll('*').remove();

    const width = 640;
    const height = 260;

    svg.attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', '100%')
      .attr('height', height);

    // Definitions for drop shadows and radial glows
    const defs = svg.append('defs');
    const filter = defs.append('filter')
      .attr('id', 'finger-glow')
      .attr('x', '-30%')
      .attr('y', '-30%')
      .attr('width', '160%')
      .attr('height', '160%');

    filter.append('feGaussianBlur')
      .attr('stdDeviation', '4')
      .attr('result', 'blur');
    filter.append('feComposite')
      .attr('in', 'SourceGraphic')
      .attr('in2', 'blur')
      .attr('operator', 'over');

    // Left Hand Container (x: 40 to 300) and Right Hand Container (x: 340 to 600)
    const leftGroup = svg.append('g').attr('transform', 'translate(30, 20)');
    const rightGroup = svg.append('g').attr('transform', 'translate(350, 20)');

    // Hand layout specifications [fingerId, x, y, width, height, rx, label, homeKey]
    const leftFingersLayout: Array<{
      id: FingerId;
      x: number;
      y: number;
      w: number;
      h: number;
      tipY: number;
      label: string;
      home: string;
    }> = [
      { id: 'left-pinky', x: 20, y: 70, w: 28, h: 90, tipY: 70, label: 'Pinky', home: 'A' },
      { id: 'left-ring', x: 56, y: 40, w: 30, h: 120, tipY: 40, label: 'Ring', home: 'S' },
      { id: 'left-middle', x: 94, y: 20, w: 32, h: 140, tipY: 20, label: 'Middle', home: 'D' },
      { id: 'left-index', x: 134, y: 35, w: 34, h: 125, tipY: 35, label: 'Index', home: 'F' },
      { id: 'left-thumb', x: 180, y: 110, w: 36, h: 70, tipY: 110, label: 'Thumb', home: 'SPC' }
    ];

    const rightFingersLayout: Array<{
      id: FingerId;
      x: number;
      y: number;
      w: number;
      h: number;
      tipY: number;
      label: string;
      home: string;
    }> = [
      { id: 'right-thumb', x: 44, y: 110, w: 36, h: 70, tipY: 110, label: 'Thumb', home: 'SPC' },
      { id: 'right-index', x: 92, y: 35, w: 34, h: 125, tipY: 35, label: 'Index', home: 'J' },
      { id: 'right-middle', x: 134, y: 20, w: 32, h: 140, tipY: 20, label: 'Middle', home: 'K' },
      { id: 'right-ring', x: 174, y: 40, w: 30, h: 120, tipY: 40, label: 'Ring', home: 'L' },
      { id: 'right-pinky', x: 212, y: 70, w: 28, h: 90, tipY: 70, label: 'Pinky', home: ';' }
    ];

    // Palm drawings
    leftGroup.append('path')
      .attr('d', 'M 20 150 C 20 210, 60 230, 140 230 C 190 230, 210 200, 210 160 L 170 150 L 130 150 L 90 150 L 50 150 Z')
      .attr('fill', isLight ? '#FFFFFF' : '#1C242F')
      .attr('stroke', isLight ? '#DCE6F2' : '#282F3A')
      .attr('stroke-width', 2);

    rightGroup.append('path')
      .attr('d', 'M 50 160 C 50 200, 70 230, 120 230 C 200 230, 240 210, 240 150 L 210 150 L 170 150 L 130 150 L 90 150 Z')
      .attr('fill', isLight ? '#FFFFFF' : '#1C242F')
      .attr('stroke', isLight ? '#DCE6F2' : '#282F3A')
      .attr('stroke-width', 2);

    // Hand Labels
    leftGroup.append('text')
      .attr('x', 115)
      .attr('y', 200)
      .attr('text-anchor', 'middle')
      .attr('fill', isLight ? '#64748B' : '#808080')
      .attr('font-size', '11px')
      .attr('font-family', 'monospace')
      .attr('font-weight', 'bold')
      .text(`LEFT HAND (${snapshot.leftHandLoadPercent}%)`);

    rightGroup.append('text')
      .attr('x', 145)
      .attr('y', 200)
      .attr('text-anchor', 'middle')
      .attr('fill', isLight ? '#64748B' : '#808080')
      .attr('font-size', '11px')
      .attr('font-family', 'monospace')
      .attr('font-weight', 'bold')
      .text(`RIGHT HAND (${snapshot.rightHandLoadPercent}%)`);

    // Helper to render fingers
    const renderHandFingers = (
      group: d3.Selection<SVGGElement, unknown, null, undefined>,
      layout: typeof leftFingersLayout
    ) => {
      layout.forEach(fLayout => {
        const stats = snapshot.fingerStats[fLayout.id] || {
          finger: fLayout.id,
          name: fLayout.label,
          hand: fLayout.id.startsWith('left') ? 'left' : 'right',
          totalHits: 0,
          errorCount: 0,
          errorRate: 0,
          accuracy: 100,
          avgLatencyMs: 150,
          strugglingKeys: [],
          loadSharePercent: 0
        };

        const metricData = getMetricValueForFinger(stats);
        const isSelected = selectedFinger === fLayout.id;
        const isStruggling = stats.errorRate >= 10.0;

        const fingerG = group.append('g')
          .attr('class', 'finger-node cursor-pointer transition-all')
          .on('click', () => {
            setSelectedFinger(prev => (prev === fLayout.id ? null : fLayout.id));
          })
          .on('mouseenter', (event: any) => {
            if (tooltipRef.current && event.currentTarget) {
              const rect = (event.currentTarget as Element).getBoundingClientRect();
              tooltipRef.current.style.opacity = '1';
              tooltipRef.current.style.left = `${rect.left + rect.width / 2}px`;
              tooltipRef.current.style.top = `${rect.top - 12}px`;
              tooltipRef.current.innerHTML = `
                <div class="font-semibold text-[#F0F3F4] flex items-center justify-between gap-3">
                  <span>${stats.name}</span>
                  <span class="font-mono text-xs px-1.5 py-0.5 rounded bg-[#22272E] text-[#39C0FA]">Home: ${fLayout.home}</span>
                </div>
                <div class="text-xs text-[#BABABA] mt-1 space-y-0.5 font-mono">
                  <div>Accuracy: <strong class="${stats.accuracy >= 95 ? 'text-[#3EB75E]' : 'text-[#F47025]'}">${stats.accuracy}%</strong></div>
                  <div>Error Rate: <strong class="${stats.errorRate > 8 ? 'text-[#FF3B3D]' : 'text-[#BABABA]'}">${stats.errorRate}%</strong> (${stats.errorCount} misses)</div>
                  <div>Hesitation: <strong>${stats.avgLatencyMs}ms</strong></div>
                  <div>Workload Share: <strong>${stats.loadSharePercent}%</strong> (${stats.totalHits} strokes)</div>
                  ${stats.strugglingKeys.length > 0 ? `<div class="text-[#FF8081] pt-1 border-t border-[#282F3A]">Weak Keys: <strong class="text-[#FF3B3D]">${stats.strugglingKeys.join(', ')}</strong></div>` : ''}
                </div>
              `;
            }
          })
          .on('mouseleave', () => {
            if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
          });

        // Finger body rectangle with rounded pill cap
        fingerG.append('rect')
          .attr('x', fLayout.x)
          .attr('y', fLayout.y)
          .attr('width', fLayout.w)
          .attr('height', fLayout.h)
          .attr('rx', fLayout.w / 2)
          .attr('fill', isLight ? '#F3F7FC' : '#22272E')
          .attr(
            'stroke',
            isSelected
              ? isLight
                ? '#03519B'
                : '#39C0FA'
              : isStruggling
              ? '#FF0003'
              : isLight
              ? '#CBD5E1'
              : '#282F3A'
          )
          .attr('stroke-width', isSelected ? 3 : isStruggling ? 2 : 1.5);

        // Finger Pad Heatmap circle
        fingerG.append('circle')
          .attr('cx', fLayout.x + fLayout.w / 2)
          .attr('cy', fLayout.y + fLayout.w / 2)
          .attr('r', (fLayout.w / 2) - 3)
          .attr('fill', metricData.color)
          .attr('filter', isStruggling || isSelected ? 'url(#finger-glow)' : null)
          .attr('opacity', 0.9);

        // Home key text on the fingertip
        fingerG.append('text')
          .attr('x', fLayout.x + fLayout.w / 2)
          .attr('y', fLayout.y + fLayout.w / 2 + 4)
          .attr('text-anchor', 'middle')
          .attr('fill', '#101214')
          .attr('font-size', '11px')
          .attr('font-family', 'monospace')
          .attr('font-weight', '900')
          .text(fLayout.home);

        // Metric badge value inside the finger shaft
        fingerG.append('text')
          .attr('x', fLayout.x + fLayout.w / 2)
          .attr('y', fLayout.y + fLayout.h - 15)
          .attr('text-anchor', 'middle')
          .attr('fill', isLight ? '#475569' : '#BABABA')
          .attr('font-size', '9px')
          .attr('font-family', 'monospace')
          .attr('font-weight', 'bold')
          .text(metric === 'errorRate' ? `${stats.errorRate}%` : metric === 'latency' ? `${stats.avgLatencyMs}m` : `${stats.loadSharePercent}%`);

        // Struggling indicator dot
        if (isStruggling) {
          fingerG.append('circle')
            .attr('cx', fLayout.x + fLayout.w / 2)
            .attr('cy', fLayout.y - 6)
            .attr('r', 3.5)
            .attr('fill', '#FF0003')
            .attr('stroke', isLight ? '#FFFFFF' : '#101214')
            .attr('stroke-width', 1);
        }
      });
    };

    renderHandFingers(leftGroup, leftFingersLayout);
    renderHandFingers(rightGroup, rightFingersLayout);
  }, [snapshot, metric, selectedFinger, colorScales, isLight]);

  // Render D3 Full Interactive Keyboard Heatmap
  useEffect(() => {
    if (!keyboardSvgRef.current) return;
    const svg = d3.select(keyboardSvgRef.current);
    svg.selectAll('*').remove();

    const kbRows = [
      [
        { code: '`', label: '`', finger: 'left-pinky', w: 32 },
        { code: '1', label: '1', finger: 'left-pinky', w: 32 },
        { code: '2', label: '2', finger: 'left-ring', w: 32 },
        { code: '3', label: '3', finger: 'left-middle', w: 32 },
        { code: '4', label: '4', finger: 'left-index', w: 32 },
        { code: '5', label: '5', finger: 'left-index', w: 32 },
        { code: '6', label: '6', finger: 'right-index', w: 32 },
        { code: '7', label: '7', finger: 'right-index', w: 32 },
        { code: '8', label: '8', finger: 'right-middle', w: 32 },
        { code: '9', label: '9', finger: 'right-ring', w: 32 },
        { code: '0', label: '0', finger: 'right-pinky', w: 32 },
        { code: '-', label: '-', finger: 'right-pinky', w: 32 },
        { code: '=', label: '=', finger: 'right-pinky', w: 32 },
        { code: 'BACKSPACE', label: '⌫', finger: 'right-pinky', w: 56 }
      ],
      [
        { code: 'TAB', label: 'Tab', finger: 'left-pinky', w: 46 },
        { code: 'Q', label: 'Q', finger: 'left-pinky', w: 32 },
        { code: 'W', label: 'W', finger: 'left-ring', w: 32 },
        { code: 'E', label: 'E', finger: 'left-middle', w: 32 },
        { code: 'R', label: 'R', finger: 'left-index', w: 32 },
        { code: 'T', label: 'T', finger: 'left-index', w: 32 },
        { code: 'Y', label: 'Y', finger: 'right-index', w: 32 },
        { code: 'U', label: 'U', finger: 'right-index', w: 32 },
        { code: 'I', label: 'I', finger: 'right-middle', w: 32 },
        { code: 'O', label: 'O', finger: 'right-ring', w: 32 },
        { code: 'P', label: 'P', finger: 'right-pinky', w: 32 },
        { code: '[', label: '[', finger: 'right-pinky', w: 32 },
        { code: ']', label: ']', finger: 'right-pinky', w: 32 },
        { code: '\\', label: '\\', finger: 'right-pinky', w: 42 }
      ],
      [
        { code: 'CAPS', label: 'Caps', finger: 'left-pinky', w: 54 },
        { code: 'A', label: 'A', finger: 'left-pinky', w: 32 },
        { code: 'S', label: 'S', finger: 'left-ring', w: 32 },
        { code: 'D', label: 'D', finger: 'left-middle', w: 32 },
        { code: 'F', label: 'F', finger: 'left-index', w: 32 },
        { code: 'G', label: 'G', finger: 'left-index', w: 32 },
        { code: 'H', label: 'H', finger: 'right-index', w: 32 },
        { code: 'J', label: 'J', finger: 'right-index', w: 32 },
        { code: 'K', label: 'K', finger: 'right-middle', w: 32 },
        { code: 'L', label: 'L', finger: 'right-ring', w: 32 },
        { code: ';', label: ';', finger: 'right-pinky', w: 32 },
        { code: "'", label: "'", finger: 'right-pinky', w: 32 },
        { code: 'ENTER', label: 'Enter', finger: 'right-pinky', w: 66 }
      ],
      [
        { code: 'SHIFT_L', label: 'Shift', finger: 'left-pinky', w: 68 },
        { code: 'Z', label: 'Z', finger: 'left-pinky', w: 32 },
        { code: 'X', label: 'X', finger: 'left-ring', w: 32 },
        { code: 'C', label: 'C', finger: 'left-middle', w: 32 },
        { code: 'V', label: 'V', finger: 'left-index', w: 32 },
        { code: 'B', label: 'B', finger: 'left-index', w: 32 },
        { code: 'N', label: 'N', finger: 'right-index', w: 32 },
        { code: 'M', label: 'M', finger: 'right-index', w: 32 },
        { code: ',', label: ',', finger: 'right-middle', w: 32 },
        { code: '.', label: '.', finger: 'right-ring', w: 32 },
        { code: '/', label: '/', finger: 'right-pinky', w: 32 },
        { code: 'SHIFT_R', label: 'Shift', finger: 'right-pinky', w: 84 }
      ],
      [
        { code: 'CTRL_L', label: 'Ctrl', finger: 'left-pinky', w: 45 },
        { code: 'ALT_L', label: 'Alt', finger: 'left-thumb', w: 40 },
        { code: 'SPACE', label: 'SPACEBAR', finger: 'right-thumb', w: 230 },
        { code: 'ALT_R', label: 'Alt', finger: 'right-thumb', w: 40 },
        { code: 'CTRL_R', label: 'Ctrl', finger: 'right-pinky', w: 45 }
      ]
    ];

    const svgWidth = 590;
    const svgHeight = 200;
    const keyH = 32;
    const gap = 4;
    const startY = 10;
    const startX = 10;

    svg.attr('viewBox', `0 0 ${svgWidth} ${svgHeight}`)
      .attr('width', '100%')
      .attr('height', svgHeight);

    let currentY = startY;

    kbRows.forEach((row) => {
      let currentX = startX;

      row.forEach((keyDef) => {
        const keyStats = snapshot.keyStats[keyDef.code] || snapshot.keyStats[keyDef.code.toUpperCase()] || {
          key: keyDef.code,
          char: keyDef.label,
          finger: keyDef.finger as FingerId,
          hand: keyDef.finger.startsWith('left') ? 'left' : 'right',
          totalHits: 0,
          correctHits: 0,
          errorCount: 0,
          accuracy: 100,
          errorRate: 0,
          avgLatencyMs: 140,
          substitutions: {},
          struggleScore: 0
        };

        const metricData = getMetricValueForKey(keyStats);
        const isFingerSelected = selectedFinger === keyDef.finger;
        const isKeySelected = selectedKey === keyDef.code;
        const isStruggling = keyStats.errorRate >= 10.0;

        const keyG = svg.append('g')
          .attr('class', 'keycap-node cursor-pointer')
          .on('click', () => {
            setSelectedKey(prev => (prev === keyDef.code ? null : keyDef.code));
            setSelectedFinger(keyDef.finger as FingerId);
          })
          .on('mouseenter', (event: any) => {
            if (tooltipRef.current && event.currentTarget) {
              const rect = (event.currentTarget as Element).getBoundingClientRect();
              tooltipRef.current.style.opacity = '1';
              tooltipRef.current.style.left = `${rect.left + rect.width / 2}px`;
              tooltipRef.current.style.top = `${rect.top - 12}px`;

              const topSub = Object.entries(keyStats.substitutions).sort((a, b) => Number(b[1]) - Number(a[1]))[0];

              tooltipRef.current.innerHTML = `
                <div class="font-semibold text-[#F0F3F4] flex items-center justify-between gap-3">
                  <span>Key: <strong>[ ${keyDef.label} ]</strong></span>
                  <span class="font-mono text-xs px-1.5 py-0.5 rounded bg-[#22272E] text-[#39C0FA]">${FINGER_DEFINITIONS[keyDef.finger as FingerId]?.name || keyDef.finger}</span>
                </div>
                <div class="text-xs text-[#BABABA] mt-1 space-y-0.5 font-mono">
                  <div>Accuracy: <strong class="${keyStats.accuracy >= 95 ? 'text-[#3EB75E]' : 'text-[#F47025]'}">${keyStats.accuracy}%</strong></div>
                  <div>Error Rate: <strong class="${keyStats.errorRate >= 10 ? 'text-[#FF3B3D]' : 'text-[#BABABA]'}">${keyStats.errorRate}%</strong> (${keyStats.errorCount} misses)</div>
                  <div>Hesitation: <strong>${keyStats.avgLatencyMs}ms</strong></div>
                  <div>Total Keystrokes: <strong>${keyStats.totalHits}</strong></div>
                  ${topSub ? `<div class="text-[#FF8F3C] pt-1 border-t border-[#282F3A]">Most frequent typo: Typed '<strong>${topSub[0]}</strong>' (${topSub[1]}x)</div>` : ''}
                </div>
              `;
            }
          })
          .on('mouseleave', () => {
            if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
          });

        // Keycap Base
        keyG.append('rect')
          .attr('x', currentX)
          .attr('y', currentY)
          .attr('width', keyDef.w)
          .attr('height', keyH)
          .attr('rx', 6)
          .attr(
            'fill',
            isKeySelected
              ? '#03519B'
              : isFingerSelected
              ? isLight
                ? '#EAF1FA'
                : '#22272E'
              : isLight
              ? '#FFFFFF'
              : '#1C242F'
          )
          .attr(
            'stroke',
            isKeySelected || isFingerSelected
              ? isLight
                ? '#03519B'
                : '#39C0FA'
              : isStruggling
              ? '#FF0003'
              : isLight
              ? '#DCE6F2'
              : '#282F3A'
          )
          .attr('stroke-width', isKeySelected || isFingerSelected ? 2 : 1);

        // Heatmap color indicator bar inside keycap
        keyG.append('rect')
          .attr('x', currentX + 3)
          .attr('y', currentY + keyH - 6)
          .attr('width', keyDef.w - 6)
          .attr('height', 3)
          .attr('rx', 1.5)
          .attr('fill', metricData.color);

        // Key Label
        keyG.append('text')
          .attr('x', currentX + keyDef.w / 2)
          .attr('y', currentY + keyH / 2 + (keyDef.label.length > 2 ? 3 : 2))
          .attr('text-anchor', 'middle')
          .attr(
            'fill',
            isKeySelected
              ? '#FFFFFF'
              : isFingerSelected
              ? isLight
                ? '#03519B'
                : '#39C0FA'
              : isLight
              ? '#0F172A'
              : '#F0F3F4'
          )
          .attr('font-size', keyDef.label.length > 3 ? '9px' : '11px')
          .attr('font-family', 'monospace')
          .attr('font-weight', 'bold')
          .text(keyDef.label);

        currentX += keyDef.w + gap;
      });

      currentY += keyH + gap;
    });
  }, [snapshot, metric, selectedFinger, selectedKey, colorScales, isLight]);

  // Handle Targeted Drill Trigger
  const handleTriggerDrill = () => {
    const drill = generateTargetedDrillForWeakKeys(studentId);
    if (onStartTargetedDrill) {
      onStartTargetedDrill(drill.passage, drill.title);
    }
  };

  const currentWeakDrill = useMemo(() => {
    return generateTargetedDrillForWeakKeys(studentId);
  }, [studentId, snapshot]);

  return (
    <div className={`bg-[#1C242F] border border-[#282F3A] rounded-3xl p-6 space-y-6 ${className}`}>
      {/* Dynamic Floating Tooltip */}
      <div
        ref={tooltipRef}
        className="fixed z-50 pointer-events-none px-3.5 py-2.5 rounded-xl bg-[#111822] border border-[#282F3A] text-xs -translate-x-1/2 -translate-y-full transition-opacity duration-150 opacity-0 min-w-[210px]"
      />

      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#282F3A] pb-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#BABABA]">
            <span>{snapshot.totalKeystrokes.toLocaleString()} keystrokes analyzed</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-semibold text-[#F0F3F4] flex items-center gap-2 mt-1">
            <Hand className="w-6 h-6 text-[#39C0FA]" />
            Finger-Position & Keyboard Struggle Heatmap
          </h2>
          <p className="text-xs text-[#BABABA]">
            Real-time biometric analytics identifying finger fatigue, high error-rate anchor keys, and bilateral hand balance.
          </p>
        </div>

        {/* Metric Selector Buttons */}
        <div className="flex flex-wrap items-center gap-2 bg-[#111822] p-1.5 rounded-2xl border border-[#282F3A]">
          <button
            onClick={() => setMetric('errorRate')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              metric === 'errorRate'
                ? 'bg-rose-500 text-white'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>Error Hotspots</span>
          </button>

          <button
            onClick={() => setMetric('latency')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              metric === 'latency'
                ? 'bg-[#F47025] text-[#101214]'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Hesitation (ms)</span>
          </button>

          <button
            onClick={() => setMetric('load')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer ${
              metric === 'load'
                ? 'bg-[#03519B] text-white'
                : 'text-[#BABABA] hover:text-[#F0F3F4] hover:bg-[#22272E]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Finger Workload</span>
          </button>
        </div>
      </div>

      {/* Top Section: Anatomical Hands Model */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Left: Interactive D3 Hands */}
        <div className="lg:col-span-8 bg-[#111822] border border-[#282F3A] rounded-3xl p-4 flex flex-col items-center relative">
          <div className="w-full flex justify-between items-center px-3 mb-1">
            <span className="text-xs font-medium text-[#BABABA] flex items-center gap-1.5">
              <Hand className="w-3.5 h-3.5 text-[#39C0FA]" />
              10-finger tactile placement model
            </span>
            <div className="flex items-center gap-2 text-xs font-mono text-[#808080]">
              <span>Optimal</span>
              <div className="w-16 h-2 rounded-full bg-gradient-to-r from-[#3EB75E] via-[#F8B81F] to-[#FF0003]" />
              <span>Struggle</span>
            </div>
          </div>

          <svg ref={handsSvgRef} className="w-full max-w-[620px]" />

          {selectedFinger && (
            <div className="mt-2 text-xs font-mono text-[#39C0FA] bg-[#39C0FA]/10 border border-[#39C0FA]/30 px-3 py-1 rounded-xl flex items-center gap-2">
              <span>Selected: <strong>{FINGER_DEFINITIONS[selectedFinger]?.name}</strong></span>
              <button
                onClick={() => setSelectedFinger(null)}
                className="text-[#BABABA] hover:text-[#F0F3F4] text-xs underline ml-2 cursor-pointer"
              >
                Clear selection
              </button>
            </div>
          )}
        </div>

        {/* Right: Workload & Hand Balance Biometrics Card */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-4 space-y-3">
            <span className="text-xs font-medium text-[#BABABA] block">
              Bilateral hand load balance
            </span>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#F0F3F4] font-semibold">Left Hand: {snapshot.leftHandLoadPercent}%</span>
                <span className="text-[#F0F3F4] font-semibold">Right Hand: {snapshot.rightHandLoadPercent}%</span>
              </div>
              <div className="h-3 w-full bg-[#1C242F] rounded-full overflow-hidden flex border border-[#282F3A]">
                <div
                  className="bg-[#F47025] h-full transition-all duration-500"
                  style={{ width: `${snapshot.leftHandLoadPercent}%` }}
                />
                <div
                  className="bg-[#39C0FA] h-full transition-all duration-500"
                  style={{ width: `${snapshot.rightHandLoadPercent}%` }}
                />
              </div>
              <div className="text-xs text-[#808080] font-mono text-center">
                Target equilibrium: 48% - 52% ({Math.abs(snapshot.leftHandLoadPercent - 50) <= 5 ? 'Optimal' : 'Asymmetric'})
              </div>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-3.5 text-center">
              <span className="text-xs font-medium text-[#BABABA] block">Overall accuracy</span>
              <span className="text-xl font-semibold font-mono text-[#F47025]">{snapshot.overallAccuracy}%</span>
            </div>
            <div className="bg-[#111822] border border-[#282F3A] rounded-2xl p-3.5 text-center">
              <span className="text-xs font-medium text-[#BABABA] block">Identified flaws</span>
              <span className="text-xl font-semibold font-mono text-rose-400">{snapshot.totalErrors} typos</span>
            </div>
          </div>

          {/* Top Weakest Finger Alert */}
          {snapshot.topStrugglingFingers[0] && (
            <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs space-y-1">
              <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Primary Bottleneck: {snapshot.topStrugglingFingers[0].name}</span>
              </div>
              <p className="text-xs text-[#BABABA]">
                Error rate of <strong className="text-rose-400 font-mono">{snapshot.topStrugglingFingers[0].errorRate}%</strong> on keys:{' '}
                <span className="font-mono font-semibold text-[#F0F3F4]">{snapshot.topStrugglingFingers[0].strugglingKeys.slice(0, 4).join(', ') || 'N/A'}</span>.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Middle Section: D3 Full Keyboard Heatmap */}
      <div className="space-y-2">
        <div className="flex justify-between items-center">
          <span className="text-xs font-medium text-[#BABABA] flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-[#39C0FA]" />
            60% keyboard keycap precision grid
          </span>
          <span className="text-xs font-mono text-[#808080]">
            Hover any key for error rate, substitutions, & hesitation
          </span>
        </div>

        <div className="bg-[#111822] border border-[#282F3A] rounded-3xl p-4 overflow-x-auto flex justify-center">
          <svg ref={keyboardSvgRef} className="w-full max-w-[620px]" />
        </div>
      </div>

      {/* Bottom Section: Top 5 Struggling Keys & 1-Click Targeted Practice Generator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
        {/* Struggling Keys Leaderboard */}
        <div className="lg:col-span-7 bg-[#111822] border border-[#282F3A] rounded-2xl p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-xs font-medium text-[#F0F3F4] flex items-center gap-2">
              <Flame className="w-4 h-4 text-rose-400" />
              Highest error rate key rankings
            </h3>
            <span className="text-xs font-mono text-[#808080]">Ranked by mis-hits</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {snapshot.topStrugglingKeys.slice(0, 8).map((ks) => (
              <div
                key={ks.key}
                onClick={() => {
                  setSelectedKey(ks.key);
                  setSelectedFinger(ks.finger);
                }}
                className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                  selectedKey === ks.key
                    ? 'bg-rose-500/20 border-rose-500/60'
                    : 'bg-[#1C242F] border-[#282F3A] hover:bg-[#22272E]'
                }`}
              >
                <div className="flex justify-between items-center mb-1">
                  <span className="w-6 h-6 rounded-lg bg-[#111822] border border-[#282F3A] font-mono font-semibold text-xs text-[#F0F3F4] flex items-center justify-center">
                    {ks.key}
                  </span>
                  <span className="text-xs font-mono font-semibold text-rose-400">
                    {ks.errorRate}%
                  </span>
                </div>
                <div className="text-xs text-[#BABABA] font-mono truncate">
                  {FINGER_DEFINITIONS[ks.finger]?.name || ks.finger}
                </div>
                <div className="text-xs text-[#808080] font-mono mt-0.5">
                  {ks.errorCount} misses / {ks.totalHits} hits
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 1-Click Targeted Practice Generator */}
        <div className="lg:col-span-5 bg-[#111822] border border-[#39C0FA]/30 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center gap-2 text-[#39C0FA] font-semibold text-xs">
              <Target className="w-4 h-4" />
              <span>Targeted Weak-Key Remediation Drill</span>
            </div>
            <h4 className="text-sm font-semibold text-[#F0F3F4] mt-1">
              {currentWeakDrill.title}
            </h4>
            <p className="text-xs text-[#BABABA] mt-1.5 leading-relaxed bg-[#1C242F] p-3 rounded-xl border border-[#282F3A] font-mono line-clamp-3">
              "{currentWeakDrill.passage}"
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-[#BABABA]">
              <span>Focus Keys: <strong className="text-[#F47025]">{currentWeakDrill.focusKeys.join(', ')}</strong></span>
              <span>Duration: <strong>60s</strong></span>
            </div>

            <button
              onClick={handleTriggerDrill}
              className="w-full py-3 bg-[#03519B] hover:bg-[#0464BC] text-white font-semibold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlaySquare className="w-4 h-4" />
              <span>Start Weak-Key Recovery Drill</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
