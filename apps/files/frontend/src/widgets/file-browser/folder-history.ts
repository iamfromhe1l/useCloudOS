export interface FolderHistory {
  paths: readonly string[]
  index: number
}

export type FolderHistoryAction =
  { type: 'visit'; path: string } | { type: 'back' } | { type: 'forward' }

export const initialFolderHistory: FolderHistory = { paths: [''], index: 0 }

const MAX_HISTORY = 50

export function reduceFolderHistory(
  state: FolderHistory,
  action: FolderHistoryAction,
): FolderHistory {
  switch (action.type) {
    case 'visit': {
      if (state.paths[state.index] === action.path) {
        return state
      }
      const paths = state.paths.slice(0, state.index + 1).concat(action.path)
      const trimmed = paths.length > MAX_HISTORY ? paths.slice(paths.length - MAX_HISTORY) : paths
      return { paths: trimmed, index: trimmed.length - 1 }
    }
    case 'back': {
      if (state.index <= 0) {
        return state
      }
      return { paths: state.paths, index: state.index - 1 }
    }
    case 'forward': {
      if (state.index >= state.paths.length - 1) {
        return state
      }
      return { paths: state.paths, index: state.index + 1 }
    }
  }
}
