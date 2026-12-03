package com.werkmonitor.measurement.application;

import com.werkmonitor.measurement.api.LiveMeasurementEvent;
import com.werkmonitor.measurement.api.MeasurementResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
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

    public void publish(MeasurementResponse measurement, long activeIncidentCount) {
        LiveMeasurementEvent event = new LiveMeasurementEvent(measurement, activeIncidentCount);
        for (SseEmitter subscriber : subscribers) {
            try {
                subscriber.send(SseEmitter.event().name("measurement").data(event));
            } catch (IOException | IllegalStateException exception) {
                subscribers.remove(subscriber);
                subscriber.completeWithError(exception);
            }
        }
    }
}
