import * as elements from './elements.js'
import * as hooks from './hooks.js'
import { Component as Base, PureComponent as PureBase } from './component.js'

// Some dependencies compile inheritance to Base.call(this, props).
function callable(base: typeof Base) {
  function Constructor(this: Base, props: elements.Props, context?: unknown) {
    Object.assign(this, new base(props, context))
  }
  Constructor.prototype = base.prototype
  return Constructor
}
const Component = callable(Base)
const PureComponent = callable(PureBase)

export { Component, PureComponent }
export {
  Activity,
  Children,
  Fragment,
  Profiler,
  StrictMode,
  Suspense,
  cloneElement,
  createContext,
  createElement,
  createRef,
  forwardRef,
  isValidElement,
  lazy,
  memo
} from './elements.js'
export {
  startTransition,
  use,
  useCallback,
  useContext,
  useDebugValue,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition
} from './hooks.js'

// Feature checks in third-party packages target the React 19 element API.
export const version = '19.0.0-solid'
export default { ...elements, ...hooks, Component, PureComponent, version }
