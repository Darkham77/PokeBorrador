# Purpose

Static and AST-level auditor regression tests for Vue templates and frontend contracts.

## Ownership

Core Architecture & QA Team.

## Local Contracts

- Keep template identifier checks deterministic using `vue/compiler-sfc` and `typescript` AST parsing.

## Key Files

- [`vueTemplateIdentifiers.spec.ts`](./vueTemplateIdentifiers.spec.ts): Verifies that all `<script setup>` Vue SFCs in `src/` declare every root identifier referenced in their `<template>`.

## Work Guidance

- Keep allowlists minimal and explicit so undeclared template identifiers fail immediately in CI.

## Verification

- `npm run test:unit tests/unit/auditors/vueTemplateIdentifiers.spec.ts`

## Child DOX Index

- _No child directories._
