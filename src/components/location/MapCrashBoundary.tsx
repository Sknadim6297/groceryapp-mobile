import { Component, type ErrorInfo, type ReactNode } from 'react';

type MapCrashBoundaryProps = {
  children: ReactNode;
  onCrash: () => void;
};

type MapCrashBoundaryState = {
  crashed: boolean;
};

/** Catches JS-side map failures so the host screen stays mounted. */
export class MapCrashBoundary extends Component<MapCrashBoundaryProps, MapCrashBoundaryState> {
  state: MapCrashBoundaryState = { crashed: false };

  static getDerivedStateFromError(): MapCrashBoundaryState {
    return { crashed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onCrash();
  }

  render() {
    if (this.state.crashed) {
      return null;
    }
    return this.props.children;
  }
}
