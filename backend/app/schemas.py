from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Body = Annotated[str, StringConstraints(strip_whitespace=True, max_length=20000)]
Priority = Literal["Low", "Medium", "High", "Critical"]
Stage = Literal["Backlog", "To Do", "In Progress", "In Review", "Completed"]
IssueType = Literal["Task", "Bug", "Feature", "Improvement"]
Role = Literal["admin", "manager", "developer"]
ProjectState = Literal["Planned", "Active", "On Hold", "Completed", "Archived"]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Credentials(Input):
    email: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    ]
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def lower_email(cls, value: str) -> str:
        return value.lower()


class Registration(Credentials):
    name: Name


class Named(Input):
    name: Name


class RoleInput(Input):
    role: Role


class TokenInput(Input):
    token: str = Field(min_length=20, max_length=128)


class ProjectEdit(Input):
    name: Name = ""
    description: Body = ""
    manager_id: int = 0
    start_date: date | None = None
    deadline: date | None = None
    priority: Priority = "Medium"
    status: ProjectState = "Planned"


class ProjectCreate(ProjectEdit):
    name: Name
    member_ids: list[int] = Field(default_factory=list, max_length=200)


class TaskEdit(Input):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)] = ""
    description: Body = ""
    assignee_id: int | None = None
    type: IssueType = "Task"
    priority: Priority = "Medium"
    status: Stage = "Backlog"
    due_date: date | None = None
    effort: int | None = Field(default=None, ge=0, le=10000)
    before_id: int | None = None
    label_ids: list[int] = Field(default_factory=list, max_length=50)


class TaskCreate(TaskEdit):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]


class CommentInput(Input):
    body: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class LabelInput(Input):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
