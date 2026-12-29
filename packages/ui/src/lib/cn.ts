import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// Tailwind's @theme names are public contract, not arbitrary color utilities.
// Teach merge about them so text colour does not delete type size and the
// consumer can replace a shape without leaving conflicting radius classes.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      radius: [
        'shape-xs',
        'shape-small',
        'shape-medium',
        'shape-large',
        'shape-extra-large',
        'shape-window',
        'shape-window-inner',
        'shape-panel',
        'shape-panel-inner',
        'shape-control',
        'shape-row',
        'shape-overlay',
        'shape-overlay-inner',
        'shape-shell',
        'shape-shell-inner',
        'shape-pill',
      ],
      text: [
        'display-large',
        'display-medium',
        'display-small',
        'headline-large',
        'headline-medium',
        'headline-small',
        'title-large',
        'title-medium',
        'title-small',
        'label-large',
        'label-medium',
        'label-small',
        'body-large',
        'body-medium',
        'body-small',
        'metric-large',
        'metric-medium',
      ],
    },
  },
})
export function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs))
}
