# UI Interaction Rules

Every interactive element must have a defined behavior and a testable outcome.

## Required states
- Default
- Hover (where relevant)
- Focus-visible
- Active/pressed
- Disabled
- Loading
- Success
- Error
- Empty
- Permission denied

## Mutation behavior
- Disable duplicate submissions while pending.
- Show pending feedback.
- Do not show success until server success.
- Map server validation errors to relevant fields.
- Preserve user input after recoverable failures.
- Roll back optimistic changes when the server rejects them.
- Refresh or reconcile server state after successful mutations.

## AI suggestions

- Only use AI capabilities included in the approved product scope.
- Keep an AI-generated suggestion separate from the current field value until the user explicitly accepts it.
- Never auto-insert an AI suggestion into a form field.
- Design pending, result, and failure feedback only where supported by the documented API contract; do not infer API timing or behavior from a screenshot.
- Under DSD-018, when AI categorization is unavailable for the $0 demo, Issue Detail shows: “AI category suggestions are unavailable for this deployment. You can choose or change the category manually.” Do not show sample suggestions or AI actions that cannot complete. Manual category selection/editing remains usable; the unavailable state is separate from empty, pending, or failed states.

## Navigation
- Every visible navigation item must route to a real implemented page or be explicitly marked unavailable.
- Avoid `href="#"` placeholders.
- Unknown routes must have a proper not-found state.

## Search and filters
- Search must query real data.
- Filters must affect results and be represented in query state.
- Empty search results must be distinguished from loading and errors.
