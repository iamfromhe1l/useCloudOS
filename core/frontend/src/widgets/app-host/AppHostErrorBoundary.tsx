import { Component, type PropsWithChildren, type ReactNode } from 'react'

import { ApplicationRecovery } from './ApplicationRecovery'
export class AppHostErrorBoundary extends Component<PropsWithChildren, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render(): ReactNode {
    return this.state.failed ? (
      <ApplicationRecovery kind="render" reopen={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    )
  }
}
