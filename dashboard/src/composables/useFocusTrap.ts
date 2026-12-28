import { type Ref, nextTick } from 'vue'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** Composable that traps keyboard focus within a container element for accessibility. */
export function useFocusTrap(containerRef: Ref<HTMLElement | null>) {
  let previouslyFocused: HTMLElement | null = null

  function getFocusable(): HTMLElement[] {
    if (!containerRef.value) return []
    return [...containerRef.value.querySelectorAll<HTMLElement>(FOCUSABLE)]
      .filter(el => el.offsetParent !== null)
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Tab') return
    const focusable = getFocusable()
    if (focusable.length === 0) return

    const first = focusable[0]!
    const last = focusable[focusable.length - 1]!

    if (e.shiftKey) {
      if (document.activeElement === first) {
        e.preventDefault()
        last.focus()
      }
    } else {
      if (document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  function activate() {
    previouslyFocused = document.activeElement as HTMLElement
    nextTick(() => {
      if (!containerRef.value) return
      containerRef.value.addEventListener('keydown', handleKeyDown)
      const focusable = getFocusable()
      if (focusable.length > 0) focusable[0]!.focus()
    })
  }

  function deactivate() {
    if (containerRef.value) {
      containerRef.value.removeEventListener('keydown', handleKeyDown)
    }
    if (previouslyFocused && previouslyFocused.focus) {
      previouslyFocused.focus()
    }
    previouslyFocused = null
  }

  return { activate, deactivate }
}
