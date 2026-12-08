package com.werkmonitor;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class WerkmonitorApplication {

    public static void main(String[] args) {
        SpringApplication.run(WerkmonitorApplication.class, args);
    }
}
