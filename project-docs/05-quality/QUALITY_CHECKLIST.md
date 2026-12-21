# Quality Checklist

Before merging a feature:
- [ ] No dead buttons, placeholder links, or fake production data.
- [ ] All forms submit to the intended API.
- [ ] Server response determines success.
- [ ] Loading, empty, validation, error, and success states exist.
- [ ] API validates all input.
- [ ] Server enforces role and tenant scope.
- [ ] Database query is scoped and indexed appropriately.
- [ ] Real-time event does not leak data.
- [ ] Background job is retry-safe.
- [ ] Tests cover happy path and failure/permission paths.
- [ ] Responsive and keyboard behavior checked.
- [ ] Logs contain no secrets.
- [ ] Documentation and project tracker updated.
