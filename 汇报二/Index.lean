import Lean
open Lean Meta Elab Command
run_cmd do
  let env ← getEnv
  let mut hits : Array Name := #[]
  for (n, c) in env.constants do
    if c.isTheorem && !n.isInternal && ["Nat","Int","List","Bool","String","Array","Option"].contains n.getRoot.toString then
      hits := hits.push n
  liftTermElabM do
    for n in hits do
      let t ← ppExpr (← getConstInfo n).type
      IO.println <| (Json.mkObj [("name", toJson n.toString), ("type", toJson t.pretty)]).compress
