import type { Directive } from 'vue'

const TOOLTIP_CLASS = 'app-tooltip'
const ARROW_CLASS = 'app-tooltip-arrow'
const GAP = 8

// Track active tooltip per element
const tooltipMap = new WeakMap<HTMLElement, { tip: HTMLElement; arrow: HTMLElement }>()

function showTooltip(el: HTMLElement) {
  const text = el.dataset.tooltip
  if (!text) return

  // Don't double-create
  if (tooltipMap.has(el)) return

  const isPre = el.hasAttribute('data-tooltip-pre')
  const tip = document.createElement('div')
  tip.className = TOOLTIP_CLASS + (isPre ? ' ' + TOOLTIP_CLASS + '--pre' : '')
  if (isPre) {
    const pre = document.createElement('pre')
    pre.textContent = text
    tip.append(pre)
  } else {
    tip.textContent = text
  }

  const arrow = document.createElement('div')
  arrow.className = ARROW_CLASS

  document.body.append(tip)
  document.body.append(arrow)
  tooltipMap.set(el, { tip, arrow })

  positionTooltip(el, tip, arrow)
}

function positionTooltip(el: HTMLElement, tip: HTMLElement, arrow: HTMLElement) {
  const rect = el.getBoundingClientRect()
  const tipRect = tip.getBoundingClientRect()

  // Preferred: above. Fallback: below if clipped at top.
  const position = el.dataset.tooltipPosition || 'top'
  let top: number
  let left: number
  let arrowTop: number
  let arrowLeft: number
  let actualPosition = position

  // Center horizontally
  left = rect.left + rect.width / 2 - tipRect.width / 2

  switch (position) {
  case 'leftbottom': {
    // Anchor top-left of tooltip to bottom-left of element
    top = rect.bottom + GAP
    left = rect.left
    arrowTop = rect.bottom + GAP - 10
    arrowLeft = rect.left + 16
    actualPosition = 'bottom'
    // Flip to left-top if clipped at bottom
    if (top + tipRect.height > window.innerHeight - 4) {
      top = rect.top - tipRect.height - GAP
      arrowTop = top + tipRect.height - 1
      actualPosition = 'top'
    }
  
  break;
  }
  case 'bottom': {
    top = rect.bottom + GAP
    arrowTop = rect.bottom + GAP - 5
    arrowLeft = rect.left + rect.width / 2 - 5
  
  break;
  }
  case 'left': {
    top = rect.top + rect.height / 2 - tipRect.height / 2
    left = rect.left - tipRect.width - GAP
    arrowTop = rect.top + rect.height / 2 - 5
    arrowLeft = rect.left - GAP - 5
  
  break;
  }
  case 'right': {
    top = rect.top + rect.height / 2 - tipRect.height / 2
    left = rect.right + GAP
    arrowTop = rect.top + rect.height / 2 - 5
    arrowLeft = rect.right + GAP - 5
  
  break;
  }
  default: {
    // top (default)
    top = rect.top - tipRect.height - GAP
    arrowTop = rect.top - GAP
    arrowLeft = rect.left + rect.width / 2 - 5

    // If clipped at top, flip to bottom
    if (top < 4) {
      top = rect.bottom + GAP
      arrowTop = rect.bottom + GAP - 5
      actualPosition = 'bottom'
    }
  }
  }

  // Clamp horizontal to viewport
  if (left < 4) left = 4
  if (left + tipRect.width > window.innerWidth - 4) {
    left = window.innerWidth - tipRect.width - 4
  }

  tip.style.top = `${top}px`
  tip.style.left = `${left}px`

  // Arrow
  arrow.className = `${ARROW_CLASS} ${ARROW_CLASS}--${actualPosition}`
  if (position !== 'leftbottom') {
    arrowLeft = rect.left + rect.width / 2 - 5
  }
  if (actualPosition === 'bottom') {
    arrowTop = rect.bottom + GAP - 10
  } else if (actualPosition === 'top' || position === 'top') {
    arrowTop = top + tipRect.height - 1
  }
  arrow.style.top = `${arrowTop}px`
  arrow.style.left = `${arrowLeft}px`
}

function hideTooltip(el: HTMLElement) {
  const entry = tooltipMap.get(el)
  if (entry) {
    entry.tip.remove()
    entry.arrow.remove()
    tooltipMap.delete(el)
  }
}

function onMouseEnter(this: HTMLElement) { showTooltip(this) }
function onMouseLeave(this: HTMLElement) { hideTooltip(this) }

export const tooltip: Directive<HTMLElement, string | undefined> = {
  mounted(el, binding) {
    applyTooltip(el, binding.value, binding.modifiers)
    el.addEventListener('mouseenter', onMouseEnter)
    el.addEventListener('mouseleave', onMouseLeave)
  },
  updated(el, binding) {
    applyTooltip(el, binding.value, binding.modifiers)
    // If tooltip is showing, reposition it with new text
    const entry = tooltipMap.get(el)
    if (entry) {
      const pre = entry.tip.querySelector('pre')
      if (pre) {
        pre.textContent = binding.value || ''
      } else {
        entry.tip.textContent = binding.value || ''
      }
      positionTooltip(el, entry.tip, entry.arrow)
    }
  },
  unmounted(el) {
    hideTooltip(el)
    el.removeEventListener('mouseenter', onMouseEnter)
    el.removeEventListener('mouseleave', onMouseLeave)
    delete el.dataset.tooltip
    delete el.dataset.tooltipPosition
  }
}

function applyTooltip(el: HTMLElement, value: string | undefined, modifiers: Partial<Record<string, boolean>>) {
  el.removeAttribute('title')

  if (value) {
    el.dataset.tooltip = value
    if (modifiers.pre) {
      el.dataset.tooltipPre = ''
    } else {
      delete el.dataset.tooltipPre
    }
    const position = modifiers.leftbottom ? 'leftbottom'
      : modifiers.bottom ? 'bottom'
      : modifiers.left ? 'left'
      : modifiers.right ? 'right'
      : undefined
    if (position) {
      el.dataset.tooltipPosition = position
    } else {
      delete el.dataset.tooltipPosition
    }
  } else {
    delete el.dataset.tooltip
    delete el.dataset.tooltipPre
    delete el.dataset.tooltipPosition
  }
}
