import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer
} from "react";
const AppStateCtx = createContext(null);

const initialState = {
  // Core event info used across screens
  event: {
    city: "",
    date: "",
    timeWindow: "",
    style: ""
  },
  constraints: {
    budget: "",
    capacity: "",
    indoorOutdoor: "",
    rooms: "",
    catering: false,
    parking: false,
    ac: false,
    distanceKm: "",
    ratingMin: "",
    amenities: ""
  },
  scheduling: {
    startTime: "",
    endTime: "",
    setupMins: 60,
    bufferMins: 15,
    staffCount: 8,
    lockedVendors: [], // ids or names
    tasks: [] // computed timeline
  }
};

function reducer(state, action) {
  switch (action.type) {
    case "HYDRATE":
      return { ...state, ...(action.payload || {}) };
    case "UPDATE_MANY": {
      // payload: { path: "event" | "constraints" | "scheduling", values: {..} }
      const { path, values } = action.payload || {};
      if (!path || !values) return state;
      return { ...state, [path]: { ...state[path], ...values } };
    }
    case "SET_TASKS": {
      return {
        ...state,
        scheduling: { ...state.scheduling, tasks: action.payload || [] }
      };
    }
    default:
      return state;
  }
}

const LS_KEY = "eventmgr.appstate.v1";

export function AppStateProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // hydrate from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) dispatch({ type: "HYDRATE", payload: JSON.parse(raw) });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // persist
  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(state));
    } catch {}
  }, [state]);

  const actions = useMemo(
    () => ({
      updateEvent(values) {
        dispatch({ type: "UPDATE_MANY", payload: { path: "event", values } });
      },
      updateConstraints(values) {
        dispatch({
          type: "UPDATE_MANY",
          payload: { path: "constraints", values }
        });
      },
      updateScheduling(values) {
        dispatch({
          type: "UPDATE_MANY",
          payload: { path: "scheduling", values }
        });
      },
      setTasks(tasks) {
        dispatch({ type: "SET_TASKS", payload: tasks });
      }
    }),
    []
  );

  const value = useMemo(() => ({ state, actions }), [state, actions]);
  return <AppStateCtx.Provider value={value}>{children}</AppStateCtx.Provider>;
}

export function useAppState() {
  const ctx = useContext(AppStateCtx);
  if (!ctx)
    throw new Error("useAppState() must be used inside <AppStateProvider>");
  return ctx;
}
