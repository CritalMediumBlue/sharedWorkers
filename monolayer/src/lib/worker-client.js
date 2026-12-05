export function connectToWorker(topics, onMessage, name) {
    const worker = new SharedWorker(
        new URL('../simulation-worker.js', import.meta.url),
        { type: 'module', name },
    );
    const port = worker.port;

    port.onmessage = (event) => onMessage(event.data);
    port.start();

    const send = (msg) => port.postMessage(msg);
    send({ type: 'subscribe', data: { topics } });

    return { send };
}

export function probeWorker(name) {
    return new Promise((resolve) => {
        const worker = new SharedWorker(
            new URL('../simulation-worker.js', import.meta.url),
            { type: 'module', name },
        );
        const port = worker.port;
        port.onmessage = (event) => {
            if (event.data.type !== 'state:hello') return;
            port.postMessage({ type: 'command:disconnect' });
            port.close();
            resolve(event.data.data);
        };
        port.start();
        port.postMessage({ type: 'command:hello' });
    });
}
