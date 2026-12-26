/** Goes between the goals and how far they are. */
export function Switch({ on, onChange }: { on: 'plan' | 'progress'; onChange: (to: 'plan' | 'progress') => void }) {
  return (
    <div className="switch" role="group" aria-label="Show">
      <button aria-pressed={on === 'plan'} onClick={() => onChange('plan')}>My goals</button>
      <button aria-pressed={on === 'progress'} onClick={() => onChange('progress')}>Am I closer?</button>
    </div>
  )
}
