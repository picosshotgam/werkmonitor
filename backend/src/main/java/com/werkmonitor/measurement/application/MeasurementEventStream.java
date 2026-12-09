package com.werkmonitor.measurement.application;

import com.werkmonitor.measurement.api.LiveMeasurementEvent;
import com.werkmonitor.measurement.api.MeasurementResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

@Component
public class MeasurementEventStream {

    private final CopyOnWriteArrayList<SseEmitter> subscribers = new CopyOnWriteArrayList<>();

    public SseEmitter subscribe() {
        SseEmitter emitter = new SseEmitter(0L);
        subscribers.add(emitter);
        emitter.onCompletion(() -> subscribers.remove(emitter));
        emitter.onTimeout(() -> {
            subscribers.remove(emitter);
            emitter.complete();
        });
        try {
            emitter.send(SseEmitter.event().name("connected").data("WerkMonitor live stream connected"));
        } catch (IOException exception) {
            subscribers.remove(emitter);
            emitter.completeWithError(exception);
        }
        return emitter;
    }

    /**
     * Tells the dashboards that a machine's alerts changed without a new reading, e.g. a no-data
     * alarm opened because the machine went silent.
     */
    public void publishAlertsChanged(String machineId) {
        send("alerts", Map.of("machineId", machineId));
    }

    public void publish(MeasurementResponse measurement, long activeIncidentCount) {
        send("measurement", new LiveMeasurementEvent(measurement, activeIncidentCount));
    }

    private void send(String name, Object data) {
        for (SseEmitter subscriber : subscribers) {
            try {
                subscriber.send(SseEmitter.event().name(name).data(data));
            } catch (IOException | IllegalStateException exception) {
                subscribers.remove(subscriber);
                subscriber.completeWithError(exception);
            }
        }
    }
}
