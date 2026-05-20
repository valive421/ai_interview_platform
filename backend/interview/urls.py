from django.urls import path

from .views import answer, health, start_interview

urlpatterns = [
    path("health/", health, name="health"),
    path("start_interview/", start_interview, name="start_interview"),
    path("answer/", answer, name="answer"),
]
