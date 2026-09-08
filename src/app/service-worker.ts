export function registerServiceWorker(): () => void {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return () => {};
    const hadController = navigator.serviceWorker.controller !== null;
    let reloadingForUpdate = false;
    const changed = (): void => {
        if (!hadController || reloadingForUpdate) return;
        reloadingForUpdate = true;
        location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", changed);
    void navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" })
        .then(registration => {
            if (navigator.onLine) void registration.update().catch(error => console.warn("service worker update failed", error));
        })
        .catch(error => console.warn("service worker registration failed", error));
    return () => navigator.serviceWorker.removeEventListener("controllerchange", changed);
}
