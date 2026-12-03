package com.werkmonitor.measurement.application;

import com.werkmonitor.incident.persistence.IncidentRepository;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
public class MeasurementStreamListener {

    private final MeasurementEventStream eventStream;
    private final IncidentRepository incidentRepository;

    public MeasurementStreamListener(
            MeasurementEventStream eventStream,
            IncidentRepository incidentRepository
    ) {
        this.eventStream = eventStream;
        this.incidentRepository = incidentRepository;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onMeasurementStored(MeasurementStoredEvent event) {
        long activeIncidentCount = incidentRepository.countActiveByMachineId(
                event.measurement().machineId()
        );
        eventStream.publish(event.measurement(), activeIncidentCount);
    }
}
