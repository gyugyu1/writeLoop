package com.writeloop.dto;

import java.util.List;

public record SavedExpressionPractice(List<Expression> expressions) {
    public record Expression(Long id, String expression) {}
}
