import "@testing-library/jest-dom";

// Polyfill ResizeObserver for Recharts / ReactFlow in jsdom
class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;
