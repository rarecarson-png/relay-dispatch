const app = require("./api/plan");
app.use(require("express").static("public"));
app.listen(process.env.PORT || 3000);
