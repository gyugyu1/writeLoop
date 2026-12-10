package com.writeloop.service;

record PromptCachePolicy(boolean enabled, String variant, String explicitKey, String retention) {
    static final PromptCachePolicy DEFAULT = variant("default");

    static PromptCachePolicy variant(String variant) {
        return new PromptCachePolicy(true, variant, null, null);
    }
}
