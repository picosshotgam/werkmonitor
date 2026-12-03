package com.werkmonitor.measurement.api;

import com.werkmonitor.measurement.application.MeasurementEventStream;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/v1/measurements")
public class MeasurementStreamController {

    private final MeasurementEventStream eventStream;

    public MeasurementStreamController(MeasurementEventStream eventStream) {
        this.eventStream = eventStream;
    }

    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        return eventStream.subscribe();
    }
}
