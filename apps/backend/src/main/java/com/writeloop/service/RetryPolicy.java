package com.writeloop.service;

enum RetryPolicy {
    none(0), standardOnce(1), standardTwice(2);

    final int retries;
    RetryPolicy(int retries) {
        this.retries = retries;
    }
}
