theorem demo_goal (p q : Prop) (hp : p) (hq : q) : q ∧ p := by
  constructor
  exact hq
  exact hp
