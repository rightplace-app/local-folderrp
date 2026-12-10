// Bundle stub for react-router-dom's useNavigate hook. Bundle has no
// router; this returns a no-op navigator. Cp'd code that calls
// `navigate("/...")` becomes a silent no-op — wire ctx.sdk.openTab or
// usePaneActions().openTab for real navigation.
export function useNavigate(): (path: string, opts?: unknown) => void {
  return (_path: string, _opts?: unknown) => {};
}
