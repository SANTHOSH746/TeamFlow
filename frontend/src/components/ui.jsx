import {
  cloneElement,
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, CircleDashed, X } from "lucide-react";
import { describe } from "../api/client";

export const stages = [
  "Backlog",
  "To Do",
  "In Progress",
  "In Review",
  "Completed",
];
export const priorities = ["Low", "Medium", "High", "Critical"];
export const issueTypes = ["Task", "Bug", "Feature", "Improvement"];
export const projectStates = [
  "Planned",
  "Active",
  "On Hold",
  "Completed",
  "Archived",
];
export const roles = ["developer", "manager", "admin"];

export function useResource(fetcher, deps) {
  const [result, setResult] = useState({ loading: true });
  const [version, setVersion] = useState(0);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;
  useEffect(() => {
    let active = true;
    setResult({ loading: true });
    Promise.resolve()
      .then(() => fetchRef.current())
      .then((data) => {
        if (active) setResult({ data, loading: false });
      })
      .catch((error) => {
        if (active) setResult({ error, loading: false });
      });
    return () => {
      active = false;
    };
  }, [...deps, version]);
  return { ...result, reload: () => setVersion((v) => v + 1) };
}
export function Boundary({ resource, children }) {
  if (resource.loading)
    return (
      <div className="skeleton-stack" role="status" aria-label="Loading">
        <div />
        <div />
        <div />
      </div>
    );
  if (resource.error)
    return (
      <div className="empty error">
        <AlertCircle />
        <p>{describe(resource.error)}</p>
        <button onClick={resource.reload}>Try again</button>
      </div>
    );
  return children(resource.data);
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <CircleDashed size={28} />
      <p>{children}</p>
    </div>
  );
}
export function Badge({ value }) {
  return (
    <span className={"badge badge-" + value.toLowerCase().replaceAll(" ", "-")}>
      {value}
    </span>
  );
}
export function Avatar({ name = "?" }) {
  return (
    <span className="avatar" title={name}>
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
export function Field({ label, children }) {
  const generatedId = useId();
  const id = children.props.id || generatedId;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, { id })}
    </div>
  );
}
export function Options({ values }) {
  return values.map((value) => <option key={value}>{value}</option>);
}
export function dateLabel(value) {
  return value
    ? new Date(value.slice(0, 10) + "T00:00:00").toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : "—";
}

const Toasts = createContext(null);
export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <Toasts.Provider value={(text, error = false) => setToast({ text, error })}>
      {children}
      {toast && (
        <div
          className={"toast " + (toast.error ? "error" : "")}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />}{" "}
          {toast.text}
          <button
            className="icon-button"
            aria-label="Dismiss message"
            onClick={() => setToast(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </Toasts.Provider>
  );
}
export const useToast = () => useContext(Toasts);

export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  const headingId = useId();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id={headingId}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function useAction(onSuccess) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(action) {
    setPending(true);
    setError("");
    try {
      const { data } = await action();
      onSuccess?.(data);
    } catch (exception) {
      setError(describe(exception));
    } finally {
      setPending(false);
    }
  }
  return { pending, error, run };
}
export function FormError({ error }) {
  return error ? (
    <p role="alert" className="form-error">
      {error}
    </p>
  ) : null;
}
