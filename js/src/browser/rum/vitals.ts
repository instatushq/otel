import type {
  INPAttribution,
  LCPAttribution,
  MetricWithAttribution
} from 'web-vitals/attribution'
import { bareUrl, type Vital, type VitalAttribution } from './records'

const lcpAttribution = (
  attribution: LCPAttribution,
  pageUrl: string
): VitalAttribution => ({
  target: attribution.target,
  url: bareUrl(attribution.url, pageUrl),
  size: attribution.lcpEntry?.size,
  phases: {
    ttfb: attribution.timeToFirstByte,
    load_delay: attribution.resourceLoadDelay,
    load_duration: attribution.resourceLoadDuration,
    render_delay: attribution.elementRenderDelay
  }
})

const inpAttribution = (
  attribution: INPAttribution,
  pageUrl: string,
  viewStart: number
): VitalAttribution => ({
  target: attribution.interactionTarget,
  url: bareUrl(attribution.longestScript?.entry.sourceURL, pageUrl),
  interactionType: attribution.interactionType,
  phases: {
    input_delay: attribution.inputDelay,
    processing: attribution.processingDuration,
    presentation: attribution.presentationDelay,
    start: attribution.interactionTime! - viewStart
  }
})

const attributionOf = (
  metric: MetricWithAttribution,
  pageUrl: string,
  viewStart: number
): VitalAttribution | undefined => {
  if (metric.name === 'LCP') return lcpAttribution(metric.attribution, pageUrl)
  if (metric.name === 'INP')
    return inpAttribution(metric.attribution, pageUrl, viewStart)
  if (metric.name === 'CLS')
    return {
      target: metric.attribution.largestShiftTarget,
      phases: { shift_time: metric.attribution.largestShiftTime! - viewStart }
    }
}

// web-vitals times interactions and shifts from the document's start, but a view
// restored from the back-forward cache starts later. A missing time becomes NaN,
// which the record leaves out.
export const vitalOf = (
  metric: MetricWithAttribution,
  pageUrl: string,
  viewStart: number
): Vital => ({
  name: metric.name,
  value: metric.value,
  attribution: attributionOf(metric, pageUrl, viewStart)
})
