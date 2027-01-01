// A browser stays silent until the first click or key press. Nothing on the website sounds by itself (user, 2026-12-29).
export const heard = () => navigator.userActivation?.hasBeenActive ?? true;
